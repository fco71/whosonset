import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

// Shown for any URL that matches no route (inside the normal layout, so the
// header and footer stay usable). Before this, unknown paths rendered React
// Router's raw "Unexpected Application Error! 404 Not Found".
const NotFoundPage: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();

  const links = [
    { to: '/', label: t('notFoundPage.home', 'Home') },
    { to: '/crew', label: t('notFoundPage.crew', 'Crew directory') },
    { to: '/collaboration', label: t('notFoundPage.collaboration', 'Groups and scripts') },
    { to: '/blog', label: t('notFoundPage.blog', 'Blog') },
  ];

  return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <p className="text-sm font-semibold uppercase tracking-wide text-blue-600">404</p>
      <h1 className="mt-2 text-3xl font-bold text-gray-900">
        {t('notFoundPage.title', 'Page not found')}
      </h1>
      <p className="mt-3 text-gray-600">
        {t('notFoundPage.body', 'The link may be old or mistyped.')}
      </p>
      <p className="mt-2 break-all text-xs text-gray-400">{location.pathname}</p>
      <nav className="mt-8 flex flex-wrap justify-center gap-3" aria-label={t('notFoundPage.linksLabel', 'Where to go next')}>
        {links.map(link => (
          <Link
            key={link.to}
            to={link.to}
            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            {link.label}
          </Link>
        ))}
      </nav>
    </div>
  );
};

export default NotFoundPage;
