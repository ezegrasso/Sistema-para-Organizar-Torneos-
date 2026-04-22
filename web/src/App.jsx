import { Navigate, Route, Routes } from 'react-router-dom'
import './App.css'

import { ProtectedRoute } from './components/ProtectedRoute'
import { RoleRoute } from './components/RoleRoute'
import { AppLayout } from './components/AppLayout'

import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'
import { DashboardPage } from './pages/DashboardPage'
import { TournamentsListPage } from './pages/TournamentsListPage'
import { CreateTournamentPage } from './pages/CreateTournamentPage'
import { GroupViewPage } from './pages/GroupViewPage'
import { BracketViewPage } from './pages/BracketViewPage'
import { PlayerMatchesPage } from './pages/PlayerMatchesPage'
import { AdminUsersPage } from './pages/AdminUsersPage'
import { ClubPage } from './pages/ClubPage'
import { ClubPublicPage } from './pages/ClubPublicPage'
import { MyRegistrationsPage } from './pages/MyRegistrationsPage'

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppLayout>
              <DashboardPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/tournaments"
        element={
          <ProtectedRoute>
            <AppLayout>
              <TournamentsListPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/my-registrations"
        element={
          <ProtectedRoute>
            <AppLayout>
              <MyRegistrationsPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/tournaments/new"
        element={
          <ProtectedRoute>
            <AppLayout>
              <RoleRoute roles={['admin', 'organizer']}>
                <CreateTournamentPage />
              </RoleRoute>
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/tournaments/:id/groups"
        element={
          <ProtectedRoute>
            <AppLayout>
              <GroupViewPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/tournaments/:id/bracket"
        element={
          <ProtectedRoute>
            <AppLayout>
              <BracketViewPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/tournaments/:id/matches"
        element={
          <ProtectedRoute>
            <AppLayout>
              <PlayerMatchesPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/club"
        element={
          <ProtectedRoute>
            <AppLayout>
              <ClubPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/clubs/:id"
        element={
          <ProtectedRoute>
            <AppLayout>
              <ClubPublicPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/admin/users"
        element={
          <ProtectedRoute>
            <AppLayout>
              <RoleRoute roles={['admin']}>
                <AdminUsersPage />
              </RoleRoute>
            </AppLayout>
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
