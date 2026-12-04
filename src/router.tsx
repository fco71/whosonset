import { createBrowserRouter, Navigate, useParams } from 'react-router-dom';
import React from 'react';
import { ProtectedRoute, PublicRoute } from './components/ProtectedRoute';

// /projects/:id/manage (retired dashboard) → the project page.
const ManageRedirect: React.FC = () => {
  const { projectId = '' } = useParams();
  return <Navigate to={`/projects/${encodeURIComponent(projectId)}`} replace />;
};

// Lazy load pages for better performance
const ProducerView = lazyWithReload(() => import('./pages/ProducerView'));
const HomePage = lazyWithReload(() => import('./pages/HomePage'));
const MyProjectsPage = lazyWithReload(() => import('./pages/MyProjectsPage'));
const SavedCrewProfilesPage = lazyWithReload(() => import('./pages/SavedCrewProfilesPage'));
const SavedProjectsPage = lazyWithReload(() => import('./pages/SavedProjectsPage'));
const CollectionsHubPage = lazyWithReload(() => import('./pages/CollectionsHubPage'));
const SocialPage = lazyWithReload(() => import('./pages/SocialPage'));
const CollaborationPage = lazyWithReload(() => import('./pages/CollaborationPage'));
const WorkspaceDetailPage = lazyWithReload(() => import('./components/Collaboration/WorkspaceDetailPage'));
const ClassDetailPage = lazyWithReload(() => import('./components/Collaboration/ClassDetailPage'));
const SettingsPage = lazyWithReload(() => import('./pages/SettingsPage'));
const JobsPage = lazyWithReload(() => import('./pages/JobsPage'));
const PostJobPage = lazyWithReload(() => import('./pages/PostJobPage'));
const JobDetailPage = lazyWithReload(() => import('./components/JobSearch/JobDetailPage'));
const DebugJobsPage = lazyWithReload(() => import('./pages/DebugJobsPage'));
const EditProfilePage = lazyWithReload(() => import('./pages/EditProfilePage'));
const PublicResumePage = lazyWithReload(() => import('./components/PublicResumePage'));
const ChatPage = lazyWithReload(() => import('./components/Chat/ChatPage'));
const LoginPage = lazyWithReload(() => import('./pages/LoginPage'));
const RegisterPage = lazyWithReload(() => import('./pages/RegisterPage'));
const EmailVerificationPage = lazyWithReload(() => import('./pages/EmailVerificationPage'));
const ForgotPasswordPage = lazyWithReload(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazyWithReload(() => import('./pages/ResetPasswordPage'));
const ApplicationDetailPage = lazyWithReload(() => import('./pages/ApplicationDetailPage'));
const JobApplicationForm = lazyWithReload(() => import('./components/JobSearch/JobApplicationForm'));
const JobApplicationDashboard = lazyWithReload(() => import('./components/JobSearch/JobApplicationDashboard'));
const ApplicationSuccessPage = lazyWithReload(() => import('./components/JobSearch/ApplicationSuccessPage'));
const EditJobApplication = lazyWithReload(() => import('./components/JobSearch/EditJobApplication'));
const JobPosterDashboard = lazyWithReload(() => import('./components/JobSearch/JobPosterDashboard'));
const JobApplicationsPage = lazyWithReload(() => import('./components/JobSearch/JobApplicationsPage'));
const JobApplicantsPage = lazyWithReload(() => import('./components/JobSearch/JobApplicantsPage'));
const AppliedJobsPage = lazyWithReload(() => import('./components/JobSearch/AppliedJobsPage'));
const SavedJobsPage = lazyWithReload(() => import('./components/JobSearch/SavedJobsPage'));
const ApplicationDashboard = lazyWithReload(() => import('./components/JobSearch/ApplicationDashboard'));
const ApplicationAnalytics = lazyWithReload(() => import('./components/JobSearch/ApplicationAnalytics'));
const JobPosterAnalytics = lazyWithReload(() => import('./components/JobSearch/JobPosterAnalytics'));
const ProjectsPage = lazyWithReload(() => import('./pages/ProjectsPage'));
const ProjectDetailPage = lazyWithReload(() => import('./pages/ProjectDetailPage'));
const AddProject = lazyWithReload(() => import('./components/AddProject'));
const SimpleEmailTestPage = lazyWithReload(() => import('./pages/SimpleEmailTestPage'));
const EmailIntegrationTestPage = lazyWithReload(() => import('./pages/EmailIntegrationTestPage'));
const PasswordResetTestPage = lazyWithReload(() => import('./pages/PasswordResetTestPage'));
const PrivacyPolicyPage = lazyWithReload(() => import('./pages/PrivacyPolicyPage'));
const TermsOfServicePage = lazyWithReload(() => import('./pages/TermsOfServicePage'));
const ContactPage = lazyWithReload(() => import('./pages/ContactPage'));
const AboutPage = lazyWithReload(() => import('./pages/AboutPage'));
const PublicCrewPage = lazyWithReload(() => import('./pages/PublicCrewPage'));
const MyStudentsPage = lazyWithReload(() => import('./pages/MyStudentsPage'));
const BlogPage = lazyWithReload(() => import('./pages/BlogPage'));
const BlogPostPage = lazyWithReload(() => import('./pages/BlogPostPage'));
const DirectoryHubPage = lazyWithReload(() => import('./pages/DirectoryHubPage'));
const DirectoryLandingPage = lazyWithReload(() => import('./pages/DirectoryLandingPage'));

// Import the main App component that will handle the layout
import App from './App';
import NotFoundPage from './pages/NotFoundPage';
import RouteErrorPage from './components/RouteErrorPage';
import { lazyWithReload } from './utilities/staleChunk';

export function createAppRouter() {
  return createBrowserRouter([
    {
      path: '/',
      element: <App />,
      // Fallback if App itself fails to render.
      errorElement: <RouteErrorPage />,
      children: [
        {
          // Pathless layout route: errors in any page render inside App (header and
          // footer stay), instead of React Router's raw error screen.
          errorElement: <RouteErrorPage />,
          children: [
            { index: true, element: <HomePage /> },
            { 
              path: 'about', 
              element: <AboutPage />
            },
            {
              path: 'blog',
              element: <BlogPage />
            },
            {
              path: 'blog/page/:pageNumber',
              element: <BlogPage />
            },
            {
              path: 'blog/:postId',
              element: <BlogPostPage />
            },
            {
              path: 'directorio',
              element: <DirectoryHubPage lang="es" />
            },
            {
              path: 'directorio/:categorySlug/:regionSlug',
              element: <DirectoryLandingPage lang="es" />
            },
            {
              path: 'directory',
              element: <DirectoryHubPage lang="en" />
            },
            {
              path: 'directory/:categorySlug/:regionSlug',
              element: <DirectoryLandingPage lang="en" />
            },
            { 
              path: 'crew', 
              element: (
                <ProtectedRoute>
                  <ProducerView />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'crew-public', 
              element: <PublicCrewPage />
            },
            { 
              path: 'projects', 
              element: (
                <ProtectedRoute>
                  <ProjectsPage />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'projects/create', 
              element: (
                <ProtectedRoute>
                  <AddProject />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'projects/:projectId', 
              element: (
                <ProtectedRoute>
                  <ProjectDetailPage />
                </ProtectedRoute>
              ) 
            },
            {
              // The old project dashboard was retired; old links land on the project page.
              path: 'projects/:projectId/manage',
              element: <ManageRedirect />
            },
            {
              // Teacher-only page that lists students who selected this user as
              // their teacher. The page itself enforces the access check (shows
              // "you're not a teacher" empty state for non-teacher users), so it
              // only needs the standard auth guard here.
              path: 'my-students',
              element: (
                <ProtectedRoute>
                  <MyStudentsPage />
                </ProtectedRoute>
              )
            },
            {
              path: 'login',
              element: (
                <PublicRoute>
                  <LoginPage />
                </PublicRoute>
              ) 
            },
            { 
              path: 'register', 
              element: (
                <PublicRoute>
                  <RegisterPage />
                </PublicRoute>
              ) 
            },
            { 
              path: 'verify-email', 
              element: (
                <ProtectedRoute>
                  <EmailVerificationPage />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'forgot-password', 
              element: (
                <PublicRoute>
                  <ForgotPasswordPage />
                </PublicRoute>
              ) 
            },
            { 
              path: 'reset-password', 
              element: (
                <PublicRoute>
                  <ResetPasswordPage />
                </PublicRoute>
              ) 
            },
            { 
              path: 'my-projects', 
              element: (
                <ProtectedRoute>
                  <MyProjectsPage />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'saved-crew', 
              element: (
                <ProtectedRoute>
                  <SavedCrewProfilesPage />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'saved-projects', 
              element: (
                <ProtectedRoute>
                  <SavedProjectsPage />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'collections', 
              element: (
                <ProtectedRoute>
                  <CollectionsHubPage />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'social', 
              element: (
                <ProtectedRoute>
                  <SocialPage />
                </ProtectedRoute>
              ) 
            },
            {
              path: 'social/requests',
              element: (
                <ProtectedRoute>
                  <Navigate to="/social?tab=requests" replace />
                </ProtectedRoute>
              )
            },
            {
              path: 'social/profile/:userId',
              element: (
                <ProtectedRoute>
                  <Navigate to="/social?tab=connections" replace />
                </ProtectedRoute>
              )
            },
            { 
              path: 'chat', 
              element: (
                <ProtectedRoute>
                  <ChatPage />
                </ProtectedRoute>
              ) 
            },
            {
              path: 'collaboration',
              element: (
                <ProtectedRoute>
                  <CollaborationPage />
                </ProtectedRoute>
              )
            },
            {
              path: 'collaboration/class/:classId',
              element: (
                <ProtectedRoute>
                  <ClassDetailPage />
                </ProtectedRoute>
              )
            },
            {
              path: 'collaboration/:workspaceId',
              element: (
                <ProtectedRoute>
                  <WorkspaceDetailPage />
                </ProtectedRoute>
              )
            },
            { 
              path: 'settings', 
              element: (
                <ProtectedRoute>
                  <SettingsPage />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'edit-profile', 
              element: (
                <ProtectedRoute>
                  <EditProfilePage />
                </ProtectedRoute>
              ) 
            },
            { path: 'resume/:uid', element: <PublicResumePage /> },
            { 
              path: 'jobs', 
              element: <JobsPage />
            },
            { 
              path: 'jobs/:jobId', 
              element: <JobDetailPage />
            },
            { 
              path: 'jobs/:jobId/apply', 
              element: (
                <ProtectedRoute>
                  <JobApplicationForm />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'applications', 
              element: (
                <ProtectedRoute>
                  <JobApplicationDashboard />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'applications/:applicationId', 
              element: (
                <ProtectedRoute>
                  <ApplicationDetailPage />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'applications/:applicationId/edit', 
              element: (
                <ProtectedRoute>
                  <EditJobApplication />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'applications/:applicationId/success', 
              element: (
                <ProtectedRoute>
                  <ApplicationSuccessPage />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'jobs/posted', 
              element: (
                <ProtectedRoute>
                  <JobPosterDashboard />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'jobs/:jobId/applications', 
              element: (
                <ProtectedRoute>
                  <JobApplicantsPage />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'post-job', 
              element: (
                <ProtectedRoute>
                  <PostJobPage />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'jobs/applied', 
              element: (
                <ProtectedRoute>
                  <AppliedJobsPage />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'jobs/saved', 
              element: (
                <ProtectedRoute>
                  <SavedJobsPage />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'applications/dashboard', 
              element: (
                <ProtectedRoute>
                  <ApplicationDashboard />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'applications/analytics', 
              element: (
                <ProtectedRoute>
                  <ApplicationAnalytics />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'jobs/analytics', 
              element: (
                <ProtectedRoute>
                  <JobPosterAnalytics />
                </ProtectedRoute>
              ) 
            },
            { 
              path: 'privacy-policy', 
              element: <PrivacyPolicyPage />
            },
            { 
              path: 'terms-of-service', 
              element: <TermsOfServicePage />
            },
            { 
              path: 'contact', 
              element: <ContactPage />
            },
            ...(process.env.NODE_ENV === 'development' ? [
              { path: 'debug-jobs', element: <DebugJobsPage /> },
              { path: 'email-test', element: <SimpleEmailTestPage /> },
              { path: 'email-integration-test', element: <EmailIntegrationTestPage /> },
              { path: 'password-reset-test', element: <PasswordResetTestPage /> },
            ] : []),
            { path: '*', element: <NotFoundPage /> },
          ],
        },
      ],
    },
  ]);
} 
