import React, { useEffect } from 'react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import NotFoundPage from '../pages/NotFoundPage';
import { isStaleChunkError, reloadOnceForStaleChunk } from '../utilities/staleChunk';

// errorElement for the router. Without one, React Router shows its raw
// "Unexpected Application Error!" screen for any render or loading error.
// A missing code chunk after a deploy reloads the page once (same guard as
// lazyWithReload); anything else gets a short message with a way out.
const RouteErrorPage: React.FC = () => {
  const error = useRouteError();
  const { t } = useTranslation();
  const staleChunk = isStaleChunkError(error);

  useEffect(() => {
    if (staleChunk) {
      reloadOnceForStaleChunk(error);
    } else {
      console.error('[RouteErrorPage] Route error:', error);
    }
  }, [error, staleChunk]);

  if (isRouteErrorResponse(error) && error.status === 404) {
    return <NotFoundPage />;
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center">
      <h1 className="text-2xl font-bold text-gray-900">
        {staleChunk
          ? t('routeError.updatedTitle', 'The site was just updated')
          : t('routeError.title', 'Something went wrong')}
      </h1>
      <p className="mt-3 text-gray-600">
        {staleChunk
          ? t('routeError.updatedBody', 'Reload the page to get the latest version.')
          : t('routeError.body', 'This page could not be shown. Reloading usually fixes it.')}
      </p>
      <div className="mt-8 flex justify-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          {t('routeError.reload', 'Reload page')}
        </button>
        <Link
          to="/"
          className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          {t('routeError.home', 'Go home')}
        </Link>
      </div>
    </div>
  );
};

export default RouteErrorPage;
