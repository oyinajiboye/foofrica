import UploadHighlightPage from './pages/UploadHighlightPage'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import CommunitiesPage from './pages/CommunitiesPage'

// Onboarding pages
import WelcomePage from './pages/onboarding/WelcomePage'
import RegisterPage from './pages/onboarding/RegisterPage'
import LoginPage from './pages/onboarding/LoginPage'
import OnboardUserType from './pages/onboarding/OnboardUserType'
import OnboardIdentity from './pages/onboarding/OnboardIdentity'
import OnboardInterests from './pages/onboarding/OnboardInterests'
import OnboardComplete from './pages/onboarding/OnboardComplete'
import RecoveryPage from './pages/onboarding/RecoveryPage'

// Main App Pages
import FeedPage from './pages/FeedPage'
import HighlightsPage from './pages/HighlightsPage'
import MessagesPage from './pages/MessagesPage'
import NotificationsPage from './pages/NotificationsPage'
import ProfilePage from './pages/ProfilePage'
import SearchPage from './pages/SearchPage'
import SettingsPage from './pages/SettingsPage'
import DirectoryPage from './pages/DirectoryPage'
import RecruitmentPage from './pages/RecruitmentPage'
import ScoutWatchlistPage from './pages/ScoutWatchlistPage'
import DiscoverPage from './pages/DiscoverPage'
import SinglePostPage from './pages/SinglePostPage'

const AdminRoutes = lazy(() => import('./admin/AdminRoutes'))

function RootEntry() {
  const { user, accessToken } = useAuth()
  if (accessToken && user?.username) return <Navigate to="/feed" replace />
  return <WelcomePage />
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Figma First Screen (Welcome) at root */}
          <Route path="/" element={<RootEntry />} />
          <Route path="/welcome" element={<Navigate to="/" replace />} />
          <Route path="/admin/*" element={<Suspense fallback={<div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#f8fafc', color: '#0f172a', fontFamily: 'Inter, system-ui, sans-serif', fontWeight: 600 }}>Loading Admin Console…</div>}><AdminRoutes /></Suspense>} />

          {/* Auth */}
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/login" element={<LoginPage />} />
          {['forgot-password', 'reset-password', 'auth/callback'].map((path) => (
            <Route key={path} path={'/' + path} element={<RecoveryPage key={path} />} />
          ))}

          {/* Onboarding flow */}
          <Route path="/onboard/user-type" element={<ProtectedRoute onboarding><OnboardUserType /></ProtectedRoute>} />
          <Route path="/onboard/identity" element={<ProtectedRoute onboarding><OnboardIdentity /></ProtectedRoute>} />
          <Route path="/onboard/interests" element={<ProtectedRoute onboarding><OnboardInterests /></ProtectedRoute>} />
          <Route path="/onboard/complete" element={<ProtectedRoute onboarding><OnboardComplete /></ProtectedRoute>} />

          {['opportunities', 'applications', 'verification', 'compare', 'cv', 'analytics', 'squad', 'alerts', 'safety', 'saved', 'moderation'].map((path) => (
            <Route
              key={path}
              path={'/' + path}
              element={
                <ProtectedRoute roles={['applications', 'squad'].includes(path) ? ['player', 'club'] : path === 'cv' ? ['player'] : undefined}>
                  <RecruitmentPage key={path} />
                </ProtectedRoute>
              }
            />
          ))}
          <Route path="/upload-highlight" element={<ProtectedRoute><UploadHighlightPage /></ProtectedRoute>} />

          {/* Main App Routes */}
          <Route path="/feed" element={<ProtectedRoute><FeedPage /></ProtectedRoute>} />
          <Route path="/communities" element={<ProtectedRoute><CommunitiesPage /></ProtectedRoute>} />
          <Route path="/highlights" element={<ProtectedRoute><HighlightsPage /></ProtectedRoute>} />
          <Route path="/messages" element={<ProtectedRoute><MessagesPage /></ProtectedRoute>} />
          <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
          <Route path="/profile/:username" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
          <Route path="/search" element={<ProtectedRoute><SearchPage /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />

          {/* Dedicated Directories */}
          <Route path="/clubs" element={<ProtectedRoute><DirectoryPage key="club" role="club" /></ProtectedRoute>} />
          <Route path="/clubs/:id" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
          <Route path="/scouts" element={<ProtectedRoute><DirectoryPage key="scout" role="scout" /></ProtectedRoute>} />
          <Route path="/scouts/watchlist" element={<ProtectedRoute roles={['scout']}><ScoutWatchlistPage /></ProtectedRoute>} />
          <Route path="/coaches" element={<ProtectedRoute><DirectoryPage key="coach" role="coach" /></ProtectedRoute>} />
          <Route path="/discover" element={<ProtectedRoute><DiscoverPage /></ProtectedRoute>} />
          <Route path="/players" element={<ProtectedRoute><DirectoryPage key="player" role="player" /></ProtectedRoute>} />
          <Route path="/post/:id" element={<ProtectedRoute><SinglePostPage /></ProtectedRoute>} />
          <Route path="*" element={<div style={{ padding: 40 }}><h1>Page not found</h1><a href="/feed">Go to your feed</a></div>} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
