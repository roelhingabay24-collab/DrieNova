import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, useSearchParams } from 'react-router';
import { LoadingBlock } from '@/components/ui/misc';
import { RouteErrorFallback } from '@/components/ui/error-boundary';
import { AdminLayout, CatalogLayout, LegalLayout, MemberLayout, PublicLayout } from '@/layouts/Layouts';
import { isStaff, useAuth } from '@/lib/auth';
import { isConfigured } from '@/lib/supabase';
import { RequireAdmin, RequireAuth, RequireGuest, RequireMember } from './guards';

// Route-level code splitting: visitors never download member or admin code, and signed-in users skip landing.
const LandingPage = lazy(() => import('@/features/catalog/LandingPage').then((m) => ({ default: m.LandingPage })));
const auth = () => import('@/features/auth/AuthPages');
const AuthCallbackPage = lazy(() => auth().then((m) => ({ default: m.AuthCallbackPage })));
const LegacyAdminLogin = lazy(() => auth().then((m) => ({ default: m.LegacyAdminLogin })));
const LoginPage = lazy(() => auth().then((m) => ({ default: m.LoginPage })));
const MfaPage = lazy(() => auth().then((m) => ({ default: m.MfaPage })));
const InvitationPage = lazy(() => auth().then((m) => ({ default: m.InvitationPage })));
const catalog = () => import('@/features/catalog/CatalogPages');
const CatalogPage = lazy(() => catalog().then((m) => ({ default: m.CatalogPage })));
const CourseDetailPage = lazy(() => catalog().then((m) => ({ default: m.CourseDetailPage })));
const NotFoundPage = lazy(() => catalog().then((m) => ({ default: m.NotFoundPage })));
const PricingPage = lazy(() => catalog().then((m) => ({ default: m.PricingPage })));
const LegalPage = lazy(() => import('@/features/legal/LegalPage').then((m) => ({ default: m.LegalPage })));
const LegalIndexPage = lazy(() => import('@/features/legal/LegalPage').then((m) => ({ default: m.LegalIndexPage })));
const InfoPage = lazy(() => import('@/features/legal/LegalPage').then((m) => ({ default: m.InfoPage })));
const FaqPage = lazy(() => import('@/features/legal/LegalPage').then((m) => ({ default: m.FaqPage })));
const DashboardPage = lazy(() => import('@/features/learning/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const LearningPage = lazy(() => import('@/features/learning/MemberPages').then((m) => ({ default: m.LearningPage })));
const LessonPlayerPage = lazy(() => import('@/features/learning/LessonPlayerPage').then((m) => ({ default: m.LessonPlayerPage })));
const ChartLibraryPage = lazy(() => import('@/features/charts/ChartLibraryView').then((m) => ({ default: m.ChartLibraryView })));

/** /trades was the journal (switched off 2026-12-19). Its chart view moved to /charts; anything else goes home. */
function TradesRedirect() {
  const [params] = useSearchParams();
  return <Navigate to={params.get('view') === 'charts' ? '/charts' : '/dashboard'} replace />;
}
const AccountPage = lazy(() => import('@/features/membership/AccountPage').then((m) => ({ default: m.AccountPage })));
const content = () => import('@/features/admin/AdminContent');
const ops = () => import('@/features/admin/AdminOps');
const AdminOverviewPage = lazy(() => ops().then((m) => ({ default: m.AdminOverviewPage })));
const AdminCoursesPage = lazy(() => content().then((m) => ({ default: m.AdminCoursesPage })));
const AdminCourseEditorPage = lazy(() => content().then((m) => ({ default: m.AdminCourseEditorPage })));
const AdminTradesPage = lazy(() => content().then((m) => ({ default: m.AdminTradesPage })));
const AdminPromotionsPage = lazy(() => ops().then((m) => ({ default: m.AdminPromotionsPage })));
const AdminMembersPage = lazy(() => ops().then((m) => ({ default: m.AdminMembersPage })));
const AdminModerationPage = lazy(() => ops().then((m) => ({ default: m.AdminModerationPage })));
const AdminRevenuePage = lazy(() => ops().then((m) => ({ default: m.AdminRevenuePage })));
const AdminAuditPage = lazy(() => ops().then((m) => ({ default: m.AdminAuditPage })));
const AdminSettingsPage = lazy(() => ops().then((m) => ({ default: m.AdminSettingsPage })));
const AdminMentorshipPage = lazy(() => import('@/features/admin/AdminMentorship').then((m) => ({ default: m.AdminMentorshipPage })));
const payments = () => import('@/features/admin/AdminPayments');
const AdminPaymentsPage = lazy(() => payments().then((m) => ({ default: m.AdminPaymentsPage })));
const AdminChartsPage = lazy(() => import('@/features/admin/AdminCharts').then((m) => ({ default: m.AdminChartsPage })));
const AdminVideosPage = lazy(() => import('@/features/admin/AdminVideos').then((m) => ({ default: m.AdminVideosPage })));
const VideoLibraryPage = lazy(() => import('@/features/videos/VideoLibraryPage').then((m) => ({ default: m.VideoLibraryPage })));
const VideoPlayerPage = lazy(() => import('@/features/videos/VideoPlayerPage').then((m) => ({ default: m.VideoPlayerPage })));
const QaPage = lazy(() => import('@/features/qa/QaPage').then((m) => ({ default: m.QaPage })));
const MenuPage = lazy(() => import('@/features/menu/MenuPage').then((m) => ({ default: m.MenuPage })));
const AdminTrailersPage = lazy(() => import('@/features/admin/AdminTrailers').then((m) => ({ default: m.AdminTrailersPage })));
const AdminQuestionsPage = lazy(() => import('@/features/admin/AdminQuestions').then((m) => ({ default: m.AdminQuestionsPage })));
const MentorshipPage = lazy(() => import('@/features/mentorship/MentorshipPage').then((m) => ({ default: m.MentorshipPage })));
const MembershipPage = lazy(() => import('@/features/membership/MembershipPage').then((m) => ({ default: m.MembershipPage })));
const AdminCommunityPage = lazy(() => import('@/features/admin/AdminCommunity').then((m) => ({ default: m.AdminCommunityPage })));
const AdminInvitationsPage = lazy(() => import('@/features/admin/AdminInvitations').then((m) => ({ default: m.AdminInvitationsPage })));
const AdminAccountPage = lazy(() => import('@/features/admin/AdminAccountPage').then((m) => ({ default: m.AdminAccountPage })));
const AdminPlansPage = lazy(() => payments().then((m) => ({ default: m.AdminPlansPage })));
const BankTransferPage = lazy(() => import('@/features/payments/BankTransferPage').then((m) => ({ default: m.BankTransferPage })));

const s = (node: ReactNode) => <Suspense fallback={<div className="p-6"><LoadingBlock /></div>}>{node}</Suspense>;

/** Public pricing for guests; signed-in learners go to /membership and staff to /admin/plans. */
function PricingRoute() {
  const { loading, userId, roles } = useAuth();
  if (isConfigured && loading) return <div className="mx-auto max-w-3xl p-8"><LoadingBlock label="Checking your session" /></div>;
  if (userId) return <Navigate to={isStaff(roles) ? '/admin/plans' : '/membership'} replace />;
  return s(<PricingPage />);
}

// There is one way in: Google (ADR 0015). Previously issued invitation links still unlock an account after sign-in.
function SignupRoute() {
  const [params] = useSearchParams();
  const code = params.get('invite');
  if (code) return <Navigate replace to={`/invitation?invite=${encodeURIComponent(code)}`} />;
  return <Navigate replace to="/login" />;
}

// Design exploration (sample data only). Excluded from production builds unless VITE_DESIGN_LAB=true.
// The lazy() sits inside the constant-folded branch so production drops the chunk and its fonts.
function designLabRoutes() {
  if (!(import.meta.env.DEV || import.meta.env.VITE_DESIGN_LAB === 'true')) return [];
  const DesignLabPage = lazy(() => import('@/features/design-lab/DesignLabPage').then((m) => ({ default: m.DesignLabPage })));
  return [{ path: 'design-lab', element: s(<DesignLabPage />) }];
}
const designLab = designLabRoutes();

export const router = createBrowserRouter([
  ...designLab,
  {
    element: <PublicLayout />,
    errorElement: <RouteErrorFallback />,
    children: [
      { index: true, element: <RequireGuest>{s(<LandingPage />)}</RequireGuest> },
      { path: 'pricing', element: <PricingRoute /> },
      { path: 'login', element: s(<LoginPage />) },
      { path: 'auth/callback', element: s(<AuthCallbackPage />) },
      { path: 'admin/login', element: s(<LegacyAdminLogin />) },
      // Pages of the old password sign-in.
      ...['apply', 'activate-account', 'confirm', 'forgot-password', 'reset-password'].map((path) => ({ path, element: <Navigate to="/login" replace /> })),
      { path: 'signup', element: <SignupRoute /> },
      { path: 'invitation', element: <RequireAuth>{s(<InvitationPage />)}</RequireAuth> },
      { path: 'mfa', element: <RequireAuth>{s(<MfaPage />)}</RequireAuth> },
      { path: '*', element: s(<NotFoundPage />) },
    ],
  },
  {
    element: <CatalogLayout />,
    errorElement: <RouteErrorFallback />,
    children: [
      { path: 'courses', element: s(<CatalogPage />) },
      { path: 'courses/:slug', element: s(<CourseDetailPage />) },
      { path: 'courses/:slug/lessons/:lessonId', element: s(<LessonPlayerPage />) },
    ],
  },
  {
    element: <LegalLayout />,
    errorElement: <RouteErrorFallback />,
    children: [
      { path: 'legal/:doc', element: s(<LegalPage />) },
      { path: 'legal', element: s(<LegalIndexPage />) },
      { path: 'about', element: s(<InfoPage page="about" />) },
      { path: 'contact', element: s(<InfoPage page="contact" />) },
      { path: 'faq', element: s(<FaqPage />) },
    ],
  },
  {
    element: <RequireMember><MemberLayout /></RequireMember>,
    errorElement: <RouteErrorFallback />,
    children: [
      { path: 'dashboard', element: s(<DashboardPage />) },
      { path: 'learn', element: s(<LearningPage />) },
      // The journal is switched off (owner, 2026-12-19); the chart library has its own page. Old links redirect.
      { path: 'trades', element: <TradesRedirect /> },
      { path: 'charts', element: s(<ChartLibraryPage />) },
      { path: 'videos', element: s(<VideoLibraryPage />) },
      { path: 'videos/:videoId', element: s(<VideoPlayerPage />) },
      { path: 'questions', element: s(<QaPage />) },
      { path: 'menu', element: s(<MenuPage />) },
      // The member community is switched off (owner, 2026-12-19). Posts and comments stay in the database.
      { path: 'community', element: <Navigate to="/dashboard" replace /> },
      { path: 'mentorship', element: s(<MentorshipPage />) },
      { path: 'membership', element: s(<MembershipPage />) },
      { path: 'account', element: s(<AccountPage />) },
      { path: 'checkout/:orderId', element: s(<BankTransferPage />) },
    ],
  },
  {
    path: 'admin',
    element: <RequireAdmin><AdminLayout /></RequireAdmin>,
    errorElement: <RouteErrorFallback />,
    children: [
      { index: true, element: s(<AdminOverviewPage />) },
      { path: 'courses', element: s(<AdminCoursesPage />) },
      { path: 'courses/:id', element: s(<AdminCourseEditorPage />) },
      { path: 'trades', element: s(<AdminTradesPage />) },
      { path: 'mentorship', element: s(<AdminMentorshipPage />) },
      { path: 'payments', element: s(<AdminPaymentsPage />) },
      { path: 'plans', element: s(<AdminPlansPage />) },
      { path: 'promotions', element: s(<AdminPromotionsPage />) },
      { path: 'videos', element: s(<AdminVideosPage />) },
      { path: 'trailers', element: s(<AdminTrailersPage />) },
      { path: 'questions', element: s(<AdminQuestionsPage />) },
      { path: 'charts', element: s(<AdminChartsPage />) },
      { path: 'community', element: s(<AdminCommunityPage />) },
      { path: 'invitations', element: s(<AdminInvitationsPage />) },
      { path: 'members', element: s(<AdminMembersPage />) },
      { path: 'moderation', element: s(<AdminModerationPage />) },
      { path: 'revenue', element: s(<AdminRevenuePage />) },
      { path: 'audit', element: s(<AdminAuditPage />) },
      { path: 'settings', element: s(<AdminSettingsPage />) },
      { path: 'account', element: s(<AdminAccountPage />) },
    ],
  },
]);
