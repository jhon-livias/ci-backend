import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import * as argon2 from 'argon2';

import { FIXED_ROLES, type FixedRole } from '../domain/access-policy.js';
import { normalizeInstitutionalEmail } from '../domain/institutional-email.js';
import { sameTicketsAccount } from '../domain/tickets-account-identity.js';
import { normalizeUserAccount, temporaryPassword, UserAccountRuleError, type NormalizedUserAccount } from '../domain/user-account.js';
import { AuditLogService } from './audit-log.service.js';
import { SessionControl } from './session-control.js';
import { AuthPrismaService } from '../infrastructure/persistence/auth-prisma.service.js';
import { UserRoleName } from '../infrastructure/persistence/generated/client.js';

const STATUSES = [
  { code: 'ACTIVE', name: 'Activo' },
  { code: 'INVITED', name: 'Invitado' },
  { code: 'SUSPENDED', name: 'Suspendido' },
  { code: 'LOCKED', name: 'Bloqueado' },
] as const;

const ROLE_ORDER = new Map<string, number>(FIXED_ROLES.map((role, index) => [role.code, index]));
const ROLE_NAMES = new Map<string, string>(FIXED_ROLES.map((role) => [role.code, role.name]));
const MODULE_ROLE: Readonly<Record<string, UserRoleName>> = {
  estudiante: UserRoleName.STUDENT,
  docente: UserRoleName.TEACHER,
  asesora: UserRoleName.ADVISOR,
  director: UserRoleName.DIRECTOR,
  administrador: UserRoleName.ADMINISTRATOR,
};

export interface StudyPlansAssignment {
  readonly role: 'faculty' | 'teacher' | 'none';
  readonly careerCodes: readonly string[];
}

export type TicketsRole = 'none' | 'tickets.admin' | 'tickets.area_manager' | 'tickets.assistant' | 'tickets.requester';

type DirectoryInput = Parameters<typeof normalizeUserAccount>[0] & {
  readonly studyPlans?: StudyPlansAssignment;
  readonly tickets?: { readonly role: TicketsRole };
  readonly totpRequired?: boolean;
};

const TICKETS_RANK = ['tickets.admin', 'tickets.area_manager', 'tickets.assistant', 'tickets.requester'] as const;
const TICKETS_ROLES = new Set<string>(TICKETS_RANK);

const ticketsOf = (dto: DirectoryInput): TicketsRole | undefined => {
  const role = dto.tickets?.role;
  if (role === 'none') return 'none';
  return role && TICKETS_ROLES.has(role) ? role : undefined;
};

const studyPlansOf = (dto: DirectoryInput): StudyPlansAssignment | undefined => {
  const value = dto.studyPlans;
  if (!value || (value.role !== 'faculty' && value.role !== 'teacher' && value.role !== 'none')) return undefined;
  return {
    role: value.role,
    careerCodes: value.careerCodes.filter((code) => /^[A-Z]{2,8}$/u.test(code)),
  };
};

const detailSelection = {
  id: true,
  email: true,
  status: true,
  siteId: true,
  profile: {
    select: {
      documentType: true,
      documentNumber: true,
      firstName: true,
      paternalLastName: true,
      maternalLastName: true,
      phone: true,
      mobileCountry: true,
      mobile: true,
    },
  },
  totpRequired: true,
  grants: { select: { permissionId: true, functionalityName: true, enabled: true } },
} as const;

export interface UserDirectoryQuery {
  readonly search?: string;
  readonly role?: FixedRole;
  readonly status?: (typeof STATUSES)[number]['code'];
  readonly siteId?: string;
  readonly system?: 'idiomas' | 'study-plans' | 'tickets';
  readonly page: number;
  readonly pageSize: number;
  readonly sort?: 'document' | 'firstName' | 'paternalLastName' | 'maternalLastName' | 'type' | 'system';
  readonly direction?: 'asc' | 'desc';
}

const ACADEMIC_SYSTEM = 'Centro de idiomas';

const selection = {
  id: true,
  profile: { select: { documentNumber: true, firstName: true, paternalLastName: true, maternalLastName: true } },
  roles: { select: { role: true } },
  totpEnabled: true,
  totpRequired: true,
  applicationRoles: { select: { applicationRole: { select: { enabled: true, code: true, name: true, application: { select: { name: true, enabled: true } } } } } },
} as const;

@Injectable()
export class UserDirectoryService {
  constructor(
    private readonly prisma: AuthPrismaService,
    @Optional() @Inject(AuditLogService) private readonly audit: AuditLogService | null = null,
    @Optional() @Inject(SessionControl) private readonly sessions: SessionControl | null = null,
  ) {}

  async list(query: UserDirectoryQuery) {
    const where = this.where(query);
    const direction = query.direction === 'desc' ? 'desc' as const : 'asc' as const;
    const skip = (query.page - 1) * query.pageSize;
    if (query.sort === 'type') return this.listByType(where, query, direction, skip);
    if (query.sort === 'system') return this.listBySystem(where, query, direction, skip);
    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: this.order(query.sort, direction),
        skip,
        take: query.pageSize,
        select: selection,
      }),
    ]);
    return this.page(query, total, users);
  }

  async get(id: string) {
    const user = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, select: detailSelection });
    if (!user) throw new NotFoundException();
    return { ...presentDetail(user), studyPlans: await this.readStudyPlans(id), tickets: await this.readTickets(id) };
  }

  async createTeacher(input: {
    readonly firstName: string;
    readonly paternalLastName: string;
    readonly maternalLastName: string;
    readonly documentNumber: string;
    readonly email: string;
    readonly mobile: string;
    readonly siteId: string;
    readonly phone?: string;
  }, actorId?: string) {
    const password = temporaryPassword();
    const draft = this.normalize({
      documentType: 'DNI',
      documentNumber: input.documentNumber,
      firstName: input.firstName,
      paternalLastName: input.paternalLastName,
      maternalLastName: input.maternalLastName,
      siteId: input.siteId,
      phone: input.phone,
      mobileCountry: '+51',
      mobile: input.mobile,
      email: input.email,
      password,
      enabled: true,
      grants: [],
    }, true);
    await this.ensureAvailable(draft);
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const created = await this.prisma.user.create({
      data: {
        username: draft.documentNumber.toLowerCase(),
        email: draft.email,
        passwordHash,
        status: 'ACTIVE',
        mustChangePassword: true,
        siteId: draft.siteId,
        profile: { create: this.profileData(draft) },
        roles: { create: [{ role: UserRoleName.TEACHER }] },
      },
      select: detailSelection,
    });
    const detail = presentDetail(created);
    await this.note(actorId, `Creó la cuenta de ${personName(detail.firstName, detail.paternalLastName)}.`);
    return { ...detail, password };
  }

  async listTeachers() {
    const users = await this.prisma.user.findMany({
      where: { deletedAt: null, roles: { some: { role: UserRoleName.TEACHER } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: detailSelection,
    });
    return users.map(presentDetail);
  }

  async create(dto: DirectoryInput, actorId?: string) {
    const assignment = studyPlansOf(dto);
    const tickets = ticketsOf(dto);
    const hasStudyPlans = assignment?.role === 'faculty' || assignment?.role === 'teacher';
    const hasTickets = Boolean(tickets && tickets !== 'none');
    const draft = this.normalize(dto, true, { allowEmptyGrants: hasStudyPlans || hasTickets });
    await this.ensureAvailable(draft);
    const resolved = draft.grants.some((grant) => grant.enabled)
      ? await this.resolveGrants(draft.grants)
      : { grants: [], roles: [] as UserRoleName[] };
    if (resolved.roles.length === 0 && !hasStudyPlans && !hasTickets) throw new BadRequestException('Elige el sistema y el rol.');
    const passwordHash = await argon2.hash(draft.password ?? '', { type: argon2.argon2id });
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            username: draft.documentNumber.toLowerCase(),
            email: draft.email,
            passwordHash,
            status: draft.enabled ? 'ACTIVE' : 'SUSPENDED',
            siteId: draft.siteId,
            profile: { create: this.profileData(draft) },
            totpRequired: dto.totpRequired !== false,
            ...(resolved.roles.length > 0 ? { roles: { create: resolved.roles.map((role) => ({ role })) } } : {}),
            ...(resolved.grants.length > 0 ? { grants: { create: resolved.grants } } : {}),
          },
          select: detailSelection,
        });
        if (assignment) await this.applyStudyPlans(tx, user.id, assignment);
        if (tickets) await this.applyTickets(tx, user.id, tickets);
        return user;
      });
      const detail = presentDetail(created);
      await this.note(actorId, `Creó la cuenta de ${personName(detail.firstName, detail.paternalLastName)}.`);
      return detail;
    } catch (error) {
      this.rethrowPersistence(error);
    }
  }

  async update(id: string, dto: DirectoryInput, actorId: string) {
    const assignment = studyPlansOf(dto);
    const tickets = ticketsOf(dto);
    const grantsProvided = dto.grants !== undefined;
    const draft = this.normalize(dto, false);
    await this.ensureAvailable(draft, id);
    const resolved = grantsProvided
      ? draft.grants.some((grant) => grant.enabled)
        ? await this.resolveGrants(draft.grants)
        : { grants: [], roles: [] as UserRoleName[] }
      : null;
    const keepsStudyPlans = assignment?.role === 'faculty' || assignment?.role === 'teacher';
    const keepsTickets = Boolean(tickets && tickets !== 'none');
    if (resolved && resolved.roles.length === 0 && !keepsStudyPlans && !keepsTickets) {
      throw new BadRequestException('Elige el sistema y el rol.');
    }
    if (actorId === id && (!draft.enabled || (resolved !== null && !resolved.roles.includes(UserRoleName.ADMINISTRATOR)))) {
      throw new BadRequestException('No puedes quitar tu propio acceso de administrador.');
    }
    const passwordHash = draft.password ? await argon2.hash(draft.password, { type: argon2.argon2id }) : null;
    const current = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: { totpRequired: true, totpEnabled: true },
    });
    if (!current) throw new NotFoundException();
    const totpRequired = typeof dto.totpRequired === 'boolean' ? dto.totpRequired : current.totpRequired;
    const totpChanged = totpRequired !== current.totpRequired || (!totpRequired && current.totpEnabled);
    const cutAccess = Boolean(passwordHash) || !draft.enabled || resolved !== null || assignment !== undefined || totpChanged;
    try {
      const detail = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.user.findFirst({ where: { id, deletedAt: null }, select: { id: true, sessionVersion: true } });
        if (!existing) throw new NotFoundException();
        const updated = await tx.user.update({
          where: { id },
          data: {
            username: draft.documentNumber.toLowerCase(),
            email: draft.email,
            status: draft.enabled ? 'ACTIVE' : 'SUSPENDED',
            siteId: draft.siteId || null,
            ...(passwordHash ? { passwordHash, passwordChangedAt: new Date() } : {}),
            ...(cutAccess ? { sessionVersion: { increment: 1 } } : {}),
            profile: { upsert: { create: this.profileData(draft), update: this.profileData(draft) } },
            ...(typeof dto.totpRequired === 'boolean'
              ? dto.totpRequired
                ? { totpRequired: true }
                : { totpRequired: false, totpEnabled: false, totpSecret: null }
              : {}),
            ...(resolved ? {
              roles: { deleteMany: {}, create: resolved.roles.map((role) => ({ role })) },
              grants: { deleteMany: {}, create: resolved.grants },
            } : {}),
          },
          select: { ...detailSelection, sessionVersion: true },
        });
        if (assignment) await this.applyStudyPlans(tx, id, assignment);
        if (tickets) await this.applyTickets(tx, id, tickets);
        if (cutAccess) {
          await tx.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
        }
        return { detail: presentDetail(updated), sessionVersion: updated.sessionVersion };
      });
      if (cutAccess) await this.sessions?.publish(id, detail.sessionVersion);
      await this.note(actorId, `Modificó la cuenta de ${personName(detail.detail.firstName, detail.detail.paternalLastName)}.`);
      return detail.detail;
    } catch (error) {
      this.rethrowPersistence(error);
    }
  }

  async resetPassword(id: string, actorId?: string): Promise<{ username: string; password: string }> {
    const user = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, select: { id: true, username: true } });
    if (!user) throw new NotFoundException();
    const password = temporaryPassword();
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await this.prisma.user.update({
      where: { id },
      data: {
        passwordHash,
        passwordChangedAt: new Date(),
        mustChangePassword: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    await this.endSessions(id);
    await this.note(actorId, `Restableció la contraseña de ${user.username}.`);
    return { username: user.username, password };
  }

  async remove(id: string, actorId: string): Promise<void> {
    if (actorId === id) throw new BadRequestException('No puedes eliminar tu propia cuenta.');
    const current = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: { profile: { select: { firstName: true, paternalLastName: true } } },
    });
    const result = await this.prisma.user.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), status: 'SUSPENDED' },
    });
    if (!result.count) throw new NotFoundException();
    await this.endSessions(id);
    await this.note(actorId, `Eliminó la cuenta de ${personName(current?.profile?.firstName ?? '', current?.profile?.paternalLastName ?? '')}.`);
  }

  async requireTotp(id: string, required: boolean, actorId?: string): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        profile: { select: { firstName: true, paternalLastName: true } },
      },
    });
    if (!user) throw new NotFoundException();
    await this.prisma.user.update({
      where: { id },
      data: required
        ? { totpRequired: true }
        : { totpRequired: false, totpEnabled: false, totpSecret: null },
    });
    await this.endSessions(id);
    const name = personName(user.profile?.firstName ?? '', user.profile?.paternalLastName ?? '');
    await this.note(actorId, required
      ? `Exigió la autenticación de dos pasos a ${name}.`
      : `Quitó la obligación de autenticación de dos pasos a ${name}.`);
  }

  async resetTotp(id: string, actorId?: string): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: {
        totpEnabled: true,
        profile: { select: { firstName: true, paternalLastName: true } },
      },
    });
    if (!user) throw new NotFoundException();
    if (!user.totpEnabled) throw new BadRequestException('La autenticación de dos pasos no está activa.');
    await this.prisma.user.update({
      where: { id },
      data: { totpEnabled: false, totpSecret: null, totpRequired: true },
    });
    await this.endSessions(id);
    const name = personName(user.profile?.firstName ?? '', user.profile?.paternalLastName ?? '');
    await this.note(actorId, `Reinició el autenticador de ${name}.`);
  }

  async requirePasswordChange(id: string, mustChangePassword: boolean, actorId?: string): Promise<void> {
    const user = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, select: { username: true } });
    if (!user) throw new NotFoundException();
    const result = await this.prisma.user.updateMany({ where: { id, deletedAt: null }, data: { mustChangePassword } });
    if (!result.count) throw new NotFoundException();
    await this.note(actorId, mustChangePassword
      ? `Marcó el cambio de contraseña al iniciar sesión de ${user.username}.`
      : `Quitó el cambio de contraseña al iniciar sesión de ${user.username}.`);
  }

  private async endSessions(userId: string): Promise<void> {
    if (this.sessions) {
      await this.sessions.cutAll(userId);
      return;
    }
    await this.prisma.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  private async note(actorId: string | undefined, action: string): Promise<void> {
    if (actorId) await this.audit?.recordFor(actorId, 'Usuarios', action);
  }

  private async listBySystem(where: ReturnType<UserDirectoryService['where']>, query: UserDirectoryQuery, direction: 'asc' | 'desc', skip: number) {
    const matched = await this.prisma.user.findMany({ where, select: selection });
    const ordered = [...matched].sort((left, right) => {
      const compared = systemLabel(left).localeCompare(systemLabel(right), 'es');
      return direction === 'desc' ? -compared : compared;
    });
    return this.page(query, ordered.length, ordered.slice(skip, skip + query.pageSize));
  }

  private async listByType(where: ReturnType<UserDirectoryService['where']>, query: UserDirectoryQuery, direction: 'asc' | 'desc', skip: number) {
    const matched = await this.prisma.user.findMany({ where, select: { id: true, roles: { select: { role: true } } } });
    const ids = this.orderByType(matched, direction).slice(skip, skip + query.pageSize).map((user) => user.id);
    const users = ids.length === 0 ? [] : await this.prisma.user.findMany({ where: { id: { in: ids } }, select: selection });
    const byId = new Map(users.map((user) => [user.id, user]));
    return this.page(query, matched.length, ids.flatMap((id) => {
      const user = byId.get(id);
      return user ? [user] : [];
    }));
  }

  private page(query: UserDirectoryQuery, total: number, users: readonly Parameters<typeof present>[0][]) {
    return {
      page: query.page,
      pageSize: query.pageSize,
      total,
      types: FIXED_ROLES.map((role) => ({ code: role.code, name: role.name })),
      statuses: STATUSES.map((status) => ({ code: status.code, name: status.name })),
      users: users.map((user) => present(user)),
    };
  }

  private where(query: UserDirectoryQuery) {
    const search = query.search?.trim();
    return {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.siteId ? { siteId: query.siteId } : {}),
      ...(query.role ? { roles: { some: { role: query.role } } } : {}),
      ...(query.system === 'idiomas' ? { roles: { some: {} } } : {}),
      ...(query.system === 'study-plans' ? { applicationRoles: { some: { applicationRole: { application: { code: 'study-plans' } } } } } : {}),
      ...(query.system === 'tickets' ? { applicationRoles: { some: { applicationRole: { application: { code: 'ci-tickets' } } } } } : {}),
      ...(search
        ? {
            OR: [
              { username: { contains: search, mode: 'insensitive' as const } },
              { profile: { is: { documentNumber: { contains: search, mode: 'insensitive' as const } } } },
              { profile: { is: { firstName: { contains: search, mode: 'insensitive' as const } } } },
              { profile: { is: { paternalLastName: { contains: search, mode: 'insensitive' as const } } } },
              { profile: { is: { maternalLastName: { contains: search, mode: 'insensitive' as const } } } },
            ],
          }
        : {}),
    };
  }

  private order(sort: UserDirectoryQuery['sort'], direction: 'asc' | 'desc') {
    const id = { id: 'asc' as const };
    switch (sort) {
      case 'document':
        return [{ profile: { documentNumber: direction } }, id];
      case 'firstName':
        return [{ profile: { firstName: direction } }, id];
      case 'maternalLastName':
        return [{ profile: { maternalLastName: direction } }, id];
      case 'type':
        return [id];
      case 'paternalLastName':
      default:
        return [{ profile: { paternalLastName: direction } }, { profile: { firstName: 'asc' as const } }, id];
    }
  }

  private orderByType<T extends { roles: readonly { role: string }[] }>(users: readonly T[], direction: 'asc' | 'desc'): T[] {
    return [...users].sort((left, right) => {
      const compared = this.typeRank(left.roles) - this.typeRank(right.roles);
      return direction === 'desc' ? -compared : compared;
    });
  }

  private typeRank(roles: readonly { role: string }[]): number {
    return roles.reduce((rank, item) => Math.min(rank, ROLE_ORDER.get(item.role) ?? ROLE_ORDER.size), ROLE_ORDER.size);
  }

  private normalize(
    input: Parameters<typeof normalizeUserAccount>[0],
    requirePassword: boolean,
    options?: { readonly allowEmptyGrants?: boolean },
  ): NormalizedUserAccount {
    try {
      return normalizeUserAccount(input, requirePassword, options);
    } catch (error) {
      if (error instanceof UserAccountRuleError) throw new BadRequestException(accountMessage(error.rule));
      throw error;
    }
  }

  private async applyStudyPlans(
    tx: Pick<AuthPrismaService, 'applicationRole' | 'userApplicationRole' | 'userCareerScope'>,
    userId: string,
    assignment: StudyPlansAssignment,
  ): Promise<void> {
    const codes = [...new Set(assignment.careerCodes)];
    if (assignment.role !== 'none' && codes.length === 0) {
      throw new BadRequestException('Indica al menos una carrera.');
    }
    await tx.userApplicationRole.deleteMany({
      where: { userId, applicationRole: { application: { code: 'study-plans' } } },
    });
    await tx.userCareerScope.deleteMany({ where: { userId } });
    if (assignment.role === 'none') return;
    const code = assignment.role === 'faculty' ? 'study-plans.faculty' : 'study-plans.teacher';
    const role = await tx.applicationRole.findFirst({
      where: { code, enabled: true, application: { code: 'study-plans' } },
      select: { id: true },
    });
    if (!role) throw new BadRequestException('El rol de planes de estudio no está registrado.');
    await tx.userApplicationRole.create({ data: { userId, applicationRoleId: role.id } });
    await tx.userCareerScope.createMany({ data: codes.map((careerCode) => ({ userId, careerCode })) });
  }

  private async readStudyPlans(userId: string): Promise<StudyPlansAssignment> {
    const [links, scopes] = await Promise.all([
      this.prisma.userApplicationRole.findMany({
        where: { userId, applicationRole: { enabled: true, application: { code: 'study-plans' } } },
        select: { applicationRole: { select: { code: true } } },
      }),
      this.prisma.userCareerScope.findMany({ where: { userId }, select: { careerCode: true }, orderBy: { careerCode: 'asc' } }),
    ]);
    const codes = links.map((link) => link.applicationRole.code);
    const role = codes.includes('study-plans.faculty') ? 'faculty' : codes.includes('study-plans.teacher') ? 'teacher' : 'none';
    return { role, careerCodes: scopes.map((scope) => scope.careerCode) };
  }

  private async readTickets(userId: string): Promise<{ role: TicketsRole }> {
    const links = await this.prisma.userApplicationRole.findMany({
      where: { userId, applicationRole: { enabled: true, application: { code: 'ci-tickets' } } },
      select: { applicationRole: { select: { code: true } } },
    });
    const codes = new Set(links.map((link) => link.applicationRole.code));
    return { role: TICKETS_RANK.find((role) => codes.has(role)) ?? 'none' };
  }

  private async applyTickets(
    tx: Pick<AuthPrismaService, 'applicationRole' | 'userApplicationRole'>,
    userId: string,
    role: TicketsRole,
  ): Promise<void> {
    await tx.userApplicationRole.deleteMany({
      where: { userId, applicationRole: { application: { code: 'ci-tickets' } } },
    });
    if (role === 'none') return;
    const found = await tx.applicationRole.findFirst({
      where: { code: role, enabled: true, application: { code: 'ci-tickets', enabled: true } },
      select: { id: true },
    });
    if (!found) throw new BadRequestException('El rol de tickets no está registrado.');
    await tx.userApplicationRole.create({ data: { userId, applicationRoleId: found.id } });
  }

  private async resolveGrants(grants: readonly NormalizedUserAccount['grants'][number][]) {
    const rows = await this.prisma.permissionFunctionality.findMany({
      where: { permission: { deletedAt: null } },
      select: { name: true, permissionId: true, permission: { select: { moduleCode: true } } },
    });
    const known = new Map(rows.map((row) => [`${row.permissionId}:${row.name.toLocaleLowerCase('es')}`, row]));
    const selected = [];
    const modules = new Set<string>();
    for (const item of grants.filter((grant) => grant.enabled)) {
      const row = known.get(`${item.permissionId}:${item.name.toLocaleLowerCase('es')}`);
      if (!row) throw new BadRequestException('No se pudo guardar el usuario.');
      selected.push({ permissionId: row.permissionId, functionalityName: row.name, enabled: true });
      modules.add(row.permission.moduleCode);
    }
    const roles = [...modules].flatMap((code) => {
      const role = MODULE_ROLE[code];
      return role ? [role] : [];
    });
    if (roles.length === 0) throw new BadRequestException('Activa al menos una funcionalidad.');
    return { grants: selected, roles };
  }

  async provisionTicketsAccount(input: {
    readonly email: string;
    readonly documentNumber: string;
    readonly fullName: string;
    readonly phone?: string;
    readonly roles: readonly ('tickets.area_manager' | 'tickets.assistant' | 'tickets.requester')[];
  }): Promise<{ userId: string; created: boolean; username: string }> {
    const email = normalizeInstitutionalEmail(input.email);
    if (!email) throw new BadRequestException('Solo se acepta el dominio @uprit.edu.pe.');
    if (email.length > 64) throw new BadRequestException('El correo es demasiado largo para usarse como usuario.');
    if (!/^\d{8}$/u.test(input.documentNumber)) throw new BadRequestException('El DNI debe tener 8 dígitos.');
    const name = splitPersonName(input.fullName);
    if (!name) throw new BadRequestException('Revisa los nombres.');
    const roles = [...new Set(input.roles)];
    if (roles.length < 1) throw new BadRequestException('Indica el rol de la cuenta.');
    const application = await this.prisma.identityApplication.findUnique({ where: { code: 'ci-tickets' } });
    if (!application?.enabled) throw new BadRequestException('La aplicación de tickets no está registrada.');
    const roleRows = await this.prisma.applicationRole.findMany({
      where: { applicationId: application.id, code: { in: roles }, enabled: true },
      select: { id: true, code: true },
    });
    if (roleRows.length !== roles.length) throw new BadRequestException('No está definido el rol de tickets.');

    const existing = await this.prisma.user.findFirst({
      where: { deletedAt: null, email: { equals: email, mode: 'insensitive' } },
      select: {
        id: true,
        profile: { select: { documentNumber: true, firstName: true, paternalLastName: true, maternalLastName: true } },
      },
    });
    if (existing) {
      if (!sameTicketsAccount(existing.profile, { documentNumber: input.documentNumber, fullName: input.fullName })) {
        throw new BadRequestException('Ese correo ya pertenece a otra persona. El DNI y los nombres deben coincidir con la cuenta existente.');
      }
      await this.grantTicketsRoles(existing.id, roleRows.map((role) => role.id));
      return { userId: existing.id, created: false, username: email };
    }
    const documentOwner = await this.prisma.user.findFirst({
      where: { deletedAt: null, profile: { is: { documentNumber: input.documentNumber } } },
      select: { id: true },
    });
    if (documentOwner) throw new ConflictException('Ese documento ya está registrado.');

    const passwordHash = await argon2.hash(input.documentNumber, { type: argon2.argon2id });
    const phone = (input.phone ?? '').trim();
    try {
      const created = await this.prisma.user.create({
        data: {
          username: email,
          email,
          passwordHash,
          status: 'ACTIVE',
          mustChangePassword: true,
          totpRequired: true,
          profile: {
            create: {
              documentType: 'DNI',
              documentNumber: input.documentNumber,
              firstName: name.firstName,
              paternalLastName: name.paternalLastName,
              ...(phone ? { phone } : {}),
              ...(phone.replace(/\D/g, '').length >= 6
                ? { mobile: phone.replace(/\D/g, '').slice(0, 15), mobileCountry: '+51' }
                : {}),
            },
          },
          applicationRoles: { create: roleRows.map((role) => ({ applicationRoleId: role.id })) },
        },
        select: { id: true },
      });
      await this.note(undefined, `Creó la cuenta de tickets de ${name.firstName} ${name.paternalLastName}.`);
      return { userId: created.id, created: true, username: email };
    } catch (error) {
      this.rethrowPersistence(error);
    }
  }

  private async grantTicketsRoles(userId: string, roleIds: readonly string[]): Promise<void> {
    const current = await this.prisma.userApplicationRole.findMany({
      where: { userId, applicationRoleId: { in: [...roleIds] } },
      select: { applicationRoleId: true },
    });
    const owned = new Set(current.map((item) => item.applicationRoleId));
    const missing = roleIds.filter((id) => !owned.has(id));
    if (missing.length === 0) return;
    await this.prisma.userApplicationRole.createMany({
      data: missing.map((applicationRoleId) => ({ userId, applicationRoleId })),
    });
  }

  private profileData(draft: NormalizedUserAccount) {
    return {
      documentType: draft.documentType,
      documentNumber: draft.documentNumber,
      firstName: draft.firstName,
      paternalLastName: draft.paternalLastName,
      maternalLastName: draft.maternalLastName || null,
      phone: draft.phone,
      mobileCountry: draft.mobile ? draft.mobileCountry : null,
      mobile: draft.mobile || null,
    };
  }

  private async ensureAvailable(draft: NormalizedUserAccount, ignoreUserId?: string): Promise<void> {
    const username = draft.documentNumber.toLowerCase();
    const matches = await this.prisma.user.findMany({
      where: {
        ...(ignoreUserId ? { id: { not: ignoreUserId } } : {}),
        OR: [
          { username },
          { email: draft.email },
          { profile: { is: { documentNumber: { equals: draft.documentNumber, mode: 'insensitive' } } } },
        ],
      },
      select: { username: true, email: true, profile: { select: { documentNumber: true } } },
      take: 5,
    });
    const documentTaken = matches.some((user) => user.username === username || user.profile?.documentNumber.toLowerCase() === username);
    const emailTaken = matches.some((user) => user.email.toLowerCase() === draft.email);
    if (documentTaken && emailTaken) throw new ConflictException('Ese documento y ese correo ya están registrados.');
    if (documentTaken) throw new ConflictException('Ese documento ya está registrado.');
    if (emailTaken) throw new ConflictException('Ese correo ya está registrado.');
  }

  private rethrowPersistence(error: unknown): never {
    if (error instanceof NotFoundException || error instanceof BadRequestException || error instanceof ConflictException) throw error;
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      const target = uniqueTarget(error);
      const documentTaken = target.includes('document') || target.includes('username');
      const emailTaken = target.includes('email');
      if (documentTaken && emailTaken) throw new ConflictException('Ese documento y ese correo ya están registrados.');
      if (documentTaken) throw new ConflictException('Ese documento ya está registrado.');
      if (emailTaken) throw new ConflictException('Ese correo ya está registrado.');
      throw new ConflictException('Ese documento o ese correo ya están registrados.');
    }
    throw error;
  }
}

const splitPersonName = (value: string): { firstName: string; paternalLastName: string } | null => {
  const parts = value.normalize('NFKC').trim().split(/\s+/u).filter(Boolean);
  const firstName = parts[0] ?? '';
  const paternalLastName = parts.slice(1).join(' ') || firstName;
  if (!/^[^<>]{1,100}$/u.test(firstName) || !/^[^<>]{1,100}$/u.test(paternalLastName)) return null;
  return { firstName, paternalLastName };
};

const uniqueTarget = (error: object): string => {
  const chunks: string[] = [];
  const visit = (value: unknown, depth: number): void => {
    if (depth > 6 || value == null) return;
    if (typeof value === 'string' || typeof value === 'number') {
      chunks.push(String(value).toLowerCase());
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item, depth + 1));
      return;
    }
    if (typeof value === 'object') {
      const record = value as Record<string, unknown>;
      for (const key of ['target', 'constraint', 'fields', 'message', 'driverAdapterError', 'cause', 'meta']) {
        if (key in record) visit(record[key], depth + 1);
      }
    }
  };
  visit(error, 0);
  return chunks.join(' ');
};

const accountMessage = (rule: UserAccountRuleError['rule']): string => {
  switch (rule) {
    case 'name': return 'Revisa los nombres.';
    case 'document': return 'Revisa el documento.';
    case 'contact': return 'Revisa el correo o el teléfono.';
    case 'email': return 'Solo se acepta el dominio @uprit.edu.pe.';
    case 'password': return 'La contraseña debe tener al menos 8 caracteres.';
    case 'site': return 'Selecciona una sede.';
    default: return 'Activa al menos una funcionalidad.';
  }
};

const presentDetail = (user: {
  id: string;
  email: string;
  status: string;
  siteId: string | null;
  profile: {
    documentType: string;
    documentNumber: string;
    firstName: string;
    paternalLastName: string;
    maternalLastName: string | null;
    phone: string | null;
    mobileCountry: string | null;
    mobile: string | null;
  } | null;
  totpRequired?: boolean;
  grants: readonly { permissionId: string; functionalityName: string; enabled: boolean }[];
}) => ({
  id: user.id,
  documentType: user.profile?.documentType ?? 'DNI',
  documentNumber: user.profile?.documentNumber ?? '',
  firstName: user.profile?.firstName ?? '',
  paternalLastName: user.profile?.paternalLastName ?? '',
  maternalLastName: user.profile?.maternalLastName ?? '',
  siteId: user.siteId ?? '',
  phone: user.profile?.phone ?? '',
  mobileCountry: user.profile?.mobileCountry ?? '+51',
  mobile: user.profile?.mobile ?? '',
  email: user.email,
  enabled: user.status === 'ACTIVE',
  totpRequired: user.totpRequired === true,
  grants: user.grants.map((grant) => ({ permissionId: grant.permissionId, name: grant.functionalityName, enabled: grant.enabled })),
});

const APPLICATION_ROLE_RANK = new Map<string, number>([
  ['tickets.admin', 0],
  ['tickets.area_manager', 1],
  ['tickets.assistant', 2],
  ['tickets.requester', 3],
  ['study-plans.faculty', 4],
  ['study-plans.teacher', 5],
]);

const present = (user: {
  id: string;
  profile: { documentNumber: string; firstName: string; paternalLastName: string; maternalLastName: string | null } | null;
  roles: readonly { role: string }[];
  totpEnabled?: boolean;
  totpRequired?: boolean;
  applicationRoles?: readonly { applicationRole: { enabled: boolean; code: string; name: string; application: { name: string; enabled: boolean } } }[];
}) => {
  const roles = [...user.roles].sort((left, right) => (ROLE_ORDER.get(left.role) ?? 0) - (ROLE_ORDER.get(right.role) ?? 0));
  const systems = systemNames(user);
  const academic = roles.map((item) => ROLE_NAMES.get(item.role)).filter((name): name is string => Boolean(name));
  const application = [...(user.applicationRoles ?? [])]
    .filter((item) => item.applicationRole.enabled && item.applicationRole.application.enabled && item.applicationRole.name.trim())
    .sort((left, right) => (APPLICATION_ROLE_RANK.get(left.applicationRole.code) ?? 9) - (APPLICATION_ROLE_RANK.get(right.applicationRole.code) ?? 9))
    .map((item) => item.applicationRole.name.trim());
  return {
    id: user.id,
    documentNumber: user.profile?.documentNumber ?? '',
    firstName: user.profile?.firstName ?? '',
    paternalLastName: user.profile?.paternalLastName ?? '',
    maternalLastName: user.profile?.maternalLastName ?? '',
    typeName: [...new Set([...academic, ...application])].join(' - '),
    roles: roles.map((item) => item.role),
    systems: [...systems],
    totpEnabled: user.totpEnabled === true,
    totpRequired: user.totpRequired === true,
  };
};

const systemNames = (user: {
  roles: readonly { role: string }[];
  applicationRoles?: readonly { applicationRole: { enabled: boolean; application: { name: string; enabled: boolean } } }[];
}): string[] => {
  const names: string[] = [];
  if (user.roles.length > 0) names.push(ACADEMIC_SYSTEM);
  for (const assignment of user.applicationRoles ?? []) {
    if (assignment.applicationRole.enabled && assignment.applicationRole.application.enabled) {
      names.push(assignment.applicationRole.application.name);
    }
  }
  return [...new Set(names)];
};

const systemLabel = (user: Parameters<typeof systemNames>[0]): string => {
  const names = systemNames(user);
  return names.length > 0 ? names.join(' · ') : 'Sin sistema';
};

const personName = (firstName: string, paternalLastName: string): string =>
  `${firstName} ${paternalLastName}`.replace(/\s+/g, ' ').trim() || 'un usuario';
