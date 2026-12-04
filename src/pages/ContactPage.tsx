import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Mail, MessageSquare } from 'lucide-react';

const CONTACT_EMAIL = 'iam@myfilmjobs.com';
const SUBJECTS = ['general', 'technical', 'account', 'business', 'feedback', 'other'] as const;

// The form used to wait one second and then show "sent" without sending anything,
// so every message was lost. There is no contact backend yet, so it now opens the
// visitor's email app with the message filled in, addressed to CONTACT_EMAIL.
const ContactPage: React.FC = () => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '',
    message: ''
  });
  const [opened, setOpened] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const subjectLabel = formData.subject
      ? t(`contactPage.subjects.${formData.subject}`)
      : t('contactPage.subjects.general');
    const subject = `[My Film Jobs] ${subjectLabel}`;
    const body = `${formData.message}\n\n— ${formData.name} <${formData.email}>`;
    window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setOpened(true);
  };

  const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500';

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-8">
          <Link
            to="/"
            className="inline-flex items-center text-indigo-600 hover:text-indigo-500 mb-4"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            {t('contactPage.back')}
          </Link>
          <h1 className="text-3xl font-bold text-gray-900">{t('contactPage.title')}</h1>
          <p className="text-gray-600 mt-2">{t('contactPage.subtitle')}</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Contact Information */}
          <div className="bg-white shadow rounded-lg p-8">
            <h2 className="text-2xl font-semibold text-gray-900 mb-6">{t('contactPage.infoTitle')}</h2>

            <div className="space-y-6">
              <div className="flex items-start space-x-4">
                <div className="flex-shrink-0">
                  <Mail className="w-6 h-6 text-indigo-600" />
                </div>
                <div>
                  <h3 className="text-lg font-medium text-gray-900">{t('contactPage.emailTitle')}</h3>
                  <a href={`mailto:${CONTACT_EMAIL}`} className="text-indigo-600 hover:text-indigo-500">{CONTACT_EMAIL}</a>
                </div>
              </div>

              <div className="flex items-start space-x-4">
                <div className="flex-shrink-0">
                  <MessageSquare className="w-6 h-6 text-indigo-600" />
                </div>
                <div>
                  <h3 className="text-lg font-medium text-gray-900">{t('contactPage.topicsTitle')}</h3>
                  <p className="text-gray-600">{t('contactPage.topicsBody')}</p>
                </div>
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-gray-200">
              <h3 className="text-lg font-medium text-gray-900 mb-4">{t('contactPage.faqTitle')}</h3>
              <div className="space-y-3">
                <div>
                  <h4 className="font-medium text-gray-900">{t('contactPage.faqPasswordQ')}</h4>
                  <p className="text-sm text-gray-600">{t('contactPage.faqPasswordA')}</p>
                </div>
                <div>
                  <h4 className="font-medium text-gray-900">{t('contactPage.faqProfileQ')}</h4>
                  <p className="text-sm text-gray-600">{t('contactPage.faqProfileA')}</p>
                </div>
                <div>
                  <h4 className="font-medium text-gray-900">{t('contactPage.faqDeleteQ')}</h4>
                  <p className="text-sm text-gray-600">{t('contactPage.faqDeleteA')}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Contact Form */}
          <div className="bg-white shadow rounded-lg p-8">
            <h2 className="text-2xl font-semibold text-gray-900 mb-2">{t('contactPage.formTitle')}</h2>
            <p className="text-sm text-gray-500 mb-6">{t('contactPage.formHint', { email: CONTACT_EMAIL })}</p>

            {opened && (
              <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-md" role="status">
                <p className="text-blue-900">{t('contactPage.opened', { email: CONTACT_EMAIL })}</p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              <div>
                <label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('contactPage.name')} *
                </label>
                <input
                  type="text"
                  id="name"
                  name="name"
                  required
                  value={formData.name}
                  onChange={handleChange}
                  className={inputClass}
                  placeholder={t('contactPage.namePlaceholder')}
                />
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('contactPage.email')} *
                </label>
                <input
                  type="email"
                  id="email"
                  name="email"
                  required
                  value={formData.email}
                  onChange={handleChange}
                  className={inputClass}
                  placeholder={t('contactPage.emailPlaceholder')}
                />
              </div>

              <div>
                <label htmlFor="subject" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('contactPage.subject')} *
                </label>
                <select
                  id="subject"
                  name="subject"
                  required
                  value={formData.subject}
                  onChange={handleChange}
                  className={inputClass}
                >
                  <option value="">{t('contactPage.subjectPlaceholder')}</option>
                  {SUBJECTS.map(subject => (
                    <option key={subject} value={subject}>{t(`contactPage.subjects.${subject}`)}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="message" className="block text-sm font-medium text-gray-700 mb-2">
                  {t('contactPage.message')} *
                </label>
                <textarea
                  id="message"
                  name="message"
                  required
                  rows={6}
                  value={formData.message}
                  onChange={handleChange}
                  className={inputClass}
                  placeholder={t('contactPage.messagePlaceholder')}
                />
              </div>

              <button
                type="submit"
                className="w-full bg-indigo-600 text-white py-2 px-4 rounded-md hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
              >
                {t('contactPage.submit')}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ContactPage;
