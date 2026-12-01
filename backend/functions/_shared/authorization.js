export function requireRole(user, allowedRoles) {
  return Boolean(user && Array.isArray(allowedRoles) && allowedRoles.includes(user.role));
}
export function requirePermission(user, permission) {
  return Boolean(user && Array.isArray(user.permissions) && user.permissions.includes(permission));
}
