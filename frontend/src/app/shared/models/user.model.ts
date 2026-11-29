/** Public user data returned by the API. */
export interface User {
  id: string;
  name: string;
  email: string;
  /** A photo is available at GET /api/users/me/avatar. */
  hasAvatar?: boolean;
  /** Can list reports and remove catalogue sheets. */
  isModerator?: boolean;
  createdAt: string;
}
