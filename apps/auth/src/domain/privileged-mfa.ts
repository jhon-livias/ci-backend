/** El segundo factor es opcional. Cualquier cuenta puede activarlo o desactivarlo. */
export const requiresMfa = (_roles: readonly string[] = [], _applicationRoles: readonly string[] = []): boolean => false;
