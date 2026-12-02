/**
 * What the signed-in employee's role allows, as the server decides it (the server enforces it either way; the page
 * only stops offering what would be refused or would come back empty). Rights are refreshed from /users/me.
 */
export function can(resource: string, action: string): boolean {
  try {
    const user = JSON.parse(localStorage.getItem('user') || 'null');
    if (!user) return false;
    if (user.role === 'OWNER' || user.role === 'SUPER_ADMIN') return true;
    return Array.isArray(user.permissions?.[resource]) && user.permissions[resource].includes(action);
  } catch {
    return false;
  }
}
