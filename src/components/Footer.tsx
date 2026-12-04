import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Mail } from 'lucide-react';

const linkClass = 'text-gray-400 hover:text-white transition-colors';

const Footer: React.FC = () => {
  const { t, i18n } = useTranslation();
  const currentYear = new Date().getFullYear();
  // The bilingual crew directory (the indexable SEO hub) had no link from any page
  // chrome; the footer now links the language version that matches the UI.
  const directoryPath = i18n.language.startsWith('es') ? '/directorio' : '/directory';

  const exploreLinks = [
    { to: directoryPath, label: t('footer.directory', 'Crew directory') },
    { to: '/collaboration', label: t('footer.groups', 'Groups and scripts') },
    { to: '/projects', label: t('footer.projects', 'Productions') },
    { to: '/jobs', label: t('footer.jobs', 'Jobs') },
    { to: '/blog', label: t('footer.blog', 'Blog') },
  ];

  return (
    <footer className="bg-gray-900 text-gray-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          {/* About */}
          <div className="col-span-1 md:col-span-2">
            <h3 className="text-white text-lg font-semibold mb-4">My Film Jobs</h3>
            <p className="text-gray-400 mb-4 max-w-md">
              {t('footer.about', 'A crew directory and collaboration tools for film and TV people. Build your profile, show your work and find your next project.')}
            </p>
            <Link to="/contact" className="inline-flex items-center text-gray-400 hover:text-white transition-colors">
              <Mail className="w-4 h-4 mr-2" />
              {t('footer.contact', 'Contact us')}
            </Link>
          </div>

          {/* Explore */}
          <nav aria-label={t('footer.explore', 'Explore')}>
            <h4 className="text-white font-medium mb-4">{t('footer.explore', 'Explore')}</h4>
            <ul className="space-y-2">
              {exploreLinks.map(link => (
                <li key={link.to}>
                  <Link to={link.to} className={linkClass}>{link.label}</Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Legal */}
          <nav aria-label={t('footer.legal', 'Legal')}>
            <h4 className="text-white font-medium mb-4">{t('footer.legal', 'Legal')}</h4>
            <ul className="space-y-2">
              <li><Link to="/privacy-policy" className={linkClass}>{t('footer.privacy', 'Privacy policy')}</Link></li>
              <li><Link to="/terms-of-service" className={linkClass}>{t('footer.terms', 'Terms of service')}</Link></li>
              <li><Link to="/contact" className={linkClass}>{t('footer.contact', 'Contact us')}</Link></li>
            </ul>
          </nav>
        </div>

        {/* Bottom Bar */}
        <div className="border-t border-gray-800 mt-8 pt-8">
          <p className="text-gray-400 text-sm">
            {t('footer.copyright', { year: currentYear, defaultValue: '© {{year}} My Film Jobs. All rights reserved.' })}
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
