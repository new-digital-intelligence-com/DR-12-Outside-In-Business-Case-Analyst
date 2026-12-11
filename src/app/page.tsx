import AssessmentPortal from '@/components/AssessmentPortal';
import { connection } from 'next/server';

export default async function Home() {
  // Serve the current release on every page load, rather than a year-cached HTML shell.
  await connection();
  return <AssessmentPortal />;
}
