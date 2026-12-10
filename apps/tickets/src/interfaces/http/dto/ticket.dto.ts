import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateNested } from 'class-validator';

const trim = () => Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

export class IncomingAttachmentDto {
  @trim() @IsString() @MaxLength(200) fileName!: string;
  @trim() @IsString() @MaxLength(120) mimeType!: string;
  @IsString() @MaxLength(2_800_000) contentBase64!: string;
}

export class CreateExternalTicketDto {
  @IsUUID() areaId!: string;
  @IsOptional() @IsUUID() originAreaId?: string;
  @IsIn(['self', 'student', 'teacher']) about!: 'self' | 'student' | 'teacher';
  @trim() @IsOptional() @IsString() @MaxLength(160) otherName?: string;
  @trim() @IsOptional() @IsString() @Matches(/^$|^\d{8}$/u) otherDocument?: string;
  @trim() @IsOptional() @IsString() @MaxLength(32) @Matches(/^$|^[A-Za-z0-9-]+$/u, { message: 'El código del alumno solo admite letras, números y guion.' }) studentCode?: string;
  @IsUUID() categoryId!: string;
  @trim() @IsString() @Length(10, 4000) description!: string;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => IncomingAttachmentDto)
  attachments?: IncomingAttachmentDto[];
}

export class CreateInternalTicketDto {
  @trim() @IsString() @Length(3, 160) assignedName!: string;
  @trim() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/u) dueOn!: string;
  @IsIn(['HIGH', 'MEDIUM', 'LOW']) priority!: 'HIGH' | 'MEDIUM' | 'LOW';
  @trim() @IsString() @Length(3, 160) categoryName!: string;
  @trim() @IsString() @Length(10, 4000) description!: string;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => IncomingAttachmentDto)
  attachments?: IncomingAttachmentDto[];
}

export class ChangeTicketStatusDto {
  @IsIn(['CREATED', 'IN_REVIEW', 'RETURNED', 'RESOLVED', 'DERIVED', 'REOPENED'])
  status!: 'CREATED' | 'IN_REVIEW' | 'RETURNED' | 'RESOLVED' | 'DERIVED' | 'REOPENED';
  @trim() @IsOptional() @IsString() @MaxLength(4000) note?: string;
  @trim() @IsOptional() @IsString() @MaxLength(160) assignedName?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => IncomingAttachmentDto)
  attachments?: IncomingAttachmentDto[];
}

export class UpdateInternalTicketDto {
  @trim() @IsString() @Length(3, 160) assignedName!: string;
  @trim() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/u) dueOn!: string;
  @IsIn(['HIGH', 'MEDIUM', 'LOW']) priority!: 'HIGH' | 'MEDIUM' | 'LOW';
  @trim() @IsString() @Length(3, 160) categoryName!: string;
  @trim() @IsString() @Length(10, 4000) description!: string;
}

export class ReopenTicketDto {
  @trim() @IsString() @Length(8, 4000) reason!: string;
}
