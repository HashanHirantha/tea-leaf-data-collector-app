import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { api } from './api/client.js';
import { Layout } from './components/Layout.jsx';
import { CapturePage } from './pages/CapturePage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { PackagesPage } from './pages/PackagesPage.jsx';
import { ReviewQueuePage } from './pages/ReviewQueuePage.jsx';
import { SampleDetailPage } from './pages/SampleDetailPage.jsx';
import { SamplesPage } from './pages/SamplesPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';
import { TrashPage } from './pages/TrashPage.jsx';

export default function App() {
  const [stats, setStats] = useState(null);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [backendError, setBackendError] = useState('');

  const refreshGlobal = useCallback(async () => {
    setLoading(true);
    try {
      const [metaData, dashData] = await Promise.all([
        api.getMeta(),
        api.getDashboard(),
      ]);
      setMeta(metaData);
      setStats(dashData);
      setBackendError('');
    } catch (err) {
      setBackendError(err.message || 'Unable to connect to TeaField backend API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshGlobal();
  }, [refreshGlobal]);

  return (
    <BrowserRouter>
      <Layout stats={stats}>
        {backendError && (
          <div className="banner banner-error">
            <strong>Backend Connection Issue:</strong> {backendError}
          </div>
        )}
        <Routes>
          <Route
            path="/"
            element={
              <DashboardPage
                stats={stats}
                loading={loading}
                onRefresh={refreshGlobal}
              />
            }
          />
          <Route
            path="/samples"
            element={
              <SamplesPage meta={meta} onGlobalRefresh={refreshGlobal} />
            }
          />
          <Route
            path="/samples/:uuid"
            element={
              <SampleDetailPage meta={meta} onGlobalRefresh={refreshGlobal} />
            }
          />
          <Route
            path="/capture"
            element={
              <CapturePage meta={meta} onGlobalRefresh={refreshGlobal} />
            }
          />
          <Route
            path="/review"
            element={
              <ReviewQueuePage meta={meta} onGlobalRefresh={refreshGlobal} />
            }
          />
          <Route
            path="/packages"
            element={<PackagesPage onGlobalRefresh={refreshGlobal} />}
          />
          <Route
            path="/trash"
            element={<TrashPage onGlobalRefresh={refreshGlobal} />}
          />
          <Route
            path="/settings"
            element={<SettingsPage onGlobalRefresh={refreshGlobal} />}
          />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}
