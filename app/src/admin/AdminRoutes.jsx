import { Routes, Route, Navigate } from 'react-router-dom'
import { AdminGuard } from './components/AdminLayout'
import AdminLoginPage from './pages/AdminLoginPage'
import AdminOverviewPage from './pages/AdminOverviewPage'
import AdminUsersPage from './pages/AdminUsersPage'
import AdminModerationPage from './pages/AdminModerationPage'
import AdminHighlightsPage from './pages/AdminHighlightsPage'
import AdminSafetyPage from './pages/AdminSafetyPage'
import AdminMessagesPage from './pages/AdminMessagesPage'
import AdminAnalyticsPage from './pages/AdminAnalyticsPage'
import AdminSettingsPage from './pages/AdminSettingsPage'

export default function AdminRoutes() {
  return (
    <Routes>
      <Route path="login" element={<AdminLoginPage />} />
      <Route path="/" element={<AdminGuard><AdminOverviewPage /></AdminGuard>} />
      <Route path="users" element={<AdminGuard><AdminUsersPage key="users" initialView="users" /></AdminGuard>} />
      <Route path="verification" element={<AdminGuard><AdminUsersPage key="verification" initialView="verification" /></AdminGuard>} />
      <Route path="moderation" element={<AdminGuard><AdminModerationPage /></AdminGuard>} />
      <Route path="highlights" element={<AdminGuard><AdminHighlightsPage /></AdminGuard>} />
      <Route path="safety" element={<AdminGuard><AdminSafetyPage /></AdminGuard>} />
      <Route path="messages" element={<AdminGuard><AdminMessagesPage /></AdminGuard>} />
      <Route path="analytics" element={<AdminGuard><AdminAnalyticsPage /></AdminGuard>} />
      <Route path="settings" element={<AdminGuard><AdminSettingsPage /></AdminGuard>} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  )
}
