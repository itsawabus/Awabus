import { useQuery } from '@tanstack/react-query';
import { getMySchool } from '../api/school.js';
import { useAuthStore } from '../store/authStore.js';
import { useViewSchoolStore } from '../store/viewSchoolStore.js';

const SCHOOL_LABELS = { route: 'Route', routes: 'Routes', passenger: 'Student', passengers: 'Students', contact: 'Parent', contacts: 'Parents' };

/**
 * The site being shown (the admin's own, or the one a Super Admin picked in
 * My sites): its type, School or Other, and the words that type uses, e.g.
 * "Areas" instead of "Routes" for an Other organization. Schools until loaded.
 */
export default function useSite() {
  const admin = useAuthStore((s) => s.admin);
  const viewing = useViewSchoolStore((s) => s.school);
  const enabled = Boolean(admin) && (admin.role !== 'superadmin' || Boolean(viewing));
  const { data } = useQuery({ queryKey: ['my-school'], queryFn: getMySchool, enabled, staleTime: 5 * 60 * 1000 });
  const org = enabled ? data?.organization : null;
  const type = org?.type || 'School';
  return { type, isOther: type === 'Other', labels: org?.labels || SCHOOL_LABELS, usernameEnding: org?.usernameEnding || '' };
}
