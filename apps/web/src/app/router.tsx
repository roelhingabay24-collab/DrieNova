import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter } from 'react-router';
import { LoadingBlock } from '@/components/ui/misc';
import { AdminLayout, MemberLayout, PublicLayout } from '@/layouts/Layouts';
import { AdminLoginPage, ForgotPasswordPage, LoginPage, MfaPage, ResetPasswordPage, SignupPage } from '@/features/auth/AuthPages';
import { CatalogPage, CourseDetailPage, NotFoundPage, PricingPage } from '@/features/catalog/CatalogPages';
import { LegalPage } from '@/features/legal/LegalPage';
import { RequestInvitationPage } from '@/features/invitations/RequestInvitationPage';
import { LandingPage } from '@/features/catalog/LandingPage';
import { RequireAdmin, RequireAuth } from './guards';

// Route-level code splitting: visitors never download member or admin code.
const member = () => import('@/features/learning/MemberPages');
const DashboardPage = lazy(() => member().then((m) => ({ default: m.DashboardPage })));
const LearningPage = lazy(() => member().then((m) => ({ default: m.LearningPage })));
const LessonPlayerPage = lazy(() => import('@/features/learning/LessonPlayerPage').then((m) => ({ default: m.LessonPlayerPage })));
const TradeFeedPage = lazy(() => import('@/features/trades/TradeFeedPage').then((m) => ({ default: m.TradeFeedPage })));
const CommunityPage = lazy(() => import('@/features/community/CommunityPage').then((m) => ({ default: m.CommunityPage })));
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
const payments = () => import('@/features/admin/AdminPayments');
const AdminPaymentsPage = lazy(() => payments().then((m) => ({ default: m.AdminPaymentsPage })));
const AdminVideosPage = lazy(() => import('@/features/admin/AdminVideos').then((m) => ({ default: m.AdminVideosPage })));
const VideoLibraryPage = lazy(() => import('@/features/videos/VideoLibraryPage').then((m) => ({ default: m.VideoLibraryPage })));
const VideoPlayerPage = lazy(() => import('@/features/videos/VideoPlayerPage').then((m) => ({ default: m.VideoPlayerPage })));
const MembershipPage = lazy(() => import('@/features/membership/MembershipPage').then((m) => ({ default: m.MembershipPage })));
const AdminCommunityPage = lazy(() => import('@/features/admin/AdminCommunity').then((m) => ({ default: m.AdminCommunityPage })));
const AdminInvitationsPage = lazy(() => import('@/features/admin/AdminInvitations').then((m) => ({ default: m.AdminInvitationsPage })));
const AdminPlansPage = lazy(() => payments().then((m) => ({ default: m.AdminPlansPage })));
const BankTransferPage = lazy(() => import('@/features/payments/BankTransferPage').then((m) => ({ default: m.BankTransferPage })));

const s = (node: ReactNode) => <Suspense fallback={<div className="p-6"><LoadingBlock /></div>}>{node}</Suspense>;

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
    children: [
      { index: true, element: <LandingPage /> },
      { path: 'courses', element: <CatalogPage /> },
      { path: 'courses/:slug', element: <CourseDetailPage /> },
      { path: 'courses/:slug/lessons/:lessonId', element: s(<LessonPlayerPage />) },
      { path: 'pricing', element: <PricingPage /> },
      { path: 'legal/:doc', element: <LegalPage /> },
      { path: 'apply', element: <RequestInvitationPage /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'admin/login', element: <AdminLoginPage /> },
      { path: 'signup', element: <SignupPage /> },
      { path: 'forgot-password', element: <ForgotPasswordPage /> },
      { path: 'reset-password', element: <RequireAuth><ResetPasswordPage /></RequireAuth> },
      { path: 'mfa', element: <RequireAuth><MfaPage /></RequireAuth> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    element: <RequireAuth><MemberLayout /></RequireAuth>,
    children: [
      { path: 'dashboard', element: s(<DashboardPage />) },
      { path: 'learn', element: s(<LearningPage />) },
      { path: 'trades', element: s(<TradeFeedPage />) },
      { path: 'videos', element: s(<VideoLibraryPage />) },
      { path: 'videos/:videoId', element: s(<VideoPlayerPage />) },
      { path: 'community', element: s(<CommunityPage />) },
      { path: 'membership', element: s(<MembershipPage />) },
      { path: 'account', element: s(<AccountPage />) },
      { path: 'checkout/:orderId', element: s(<BankTransferPage />) },
    ],
  },
  {
    path: 'admin',
    element: <RequireAdmin><AdminLayout /></RequireAdmin>,
    children: [
      { index: true, element: s(<AdminOverviewPage />) },
      { path: 'courses', element: s(<AdminCoursesPage />) },
      { path: 'courses/:id', element: s(<AdminCourseEditorPage />) },
      { path: 'trades', element: s(<AdminTradesPage />) },
      { path: 'payments', element: s(<AdminPaymentsPage />) },
      { path: 'plans', element: s(<AdminPlansPage />) },
      { path: 'promotions', element: s(<AdminPromotionsPage />) },
      { path: 'videos', element: s(<AdminVideosPage />) },
      { path: 'community', element: s(<AdminCommunityPage />) },
      { path: 'invitations', element: s(<AdminInvitationsPage />) },
      { path: 'members', element: s(<AdminMembersPage />) },
      { path: 'moderation', element: s(<AdminModerationPage />) },
      { path: 'revenue', element: s(<AdminRevenuePage />) },
      { path: 'audit', element: s(<AdminAuditPage />) },
      { path: 'settings', element: s(<AdminSettingsPage />) },
    ],
  },
]);
