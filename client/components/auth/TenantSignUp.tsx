import React, { useState } from 'react';
import { api } from '../../services/api';
import { Building2, Mail, User, Lock, ArrowRight, Loader2, CheckCircle2 } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { AuthLanguageDropdown } from './AuthLanguageDropdown';
import { AuthLegalFooterLinks } from './AuthLegalFooterLinks';

const AUTH_HERO_VIDEO_SRC = `${import.meta.env.BASE_URL}res/dsphere-black.mp4`;
const AUTH_BRAND_IMG_SRC = `${import.meta.env.BASE_URL}res/dsphere-brand.svg`;

function AuthSplitHeroVideo() {
    const { t } = useLanguage();
    return (
        <div className="order-2 flex min-h-0 w-full flex-col p-4 sm:p-5 lg:order-2 lg:h-full lg:min-h-0 lg:min-w-0 lg:flex-1 lg:basis-0 lg:overflow-hidden lg:p-4 xl:p-6">
            <div className="flex min-h-[min(40vh,320px)] w-full min-w-0 flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl bg-black px-6 py-8 sm:min-h-0 sm:rounded-3xl sm:px-8 xl:px-12 lg:min-h-0">
                <video
                    className="block h-auto w-full max-w-lg"
                    src={AUTH_HERO_VIDEO_SRC}
                    autoPlay
                    loop
                    muted
                    playsInline
                    preload="metadata"
                    aria-hidden
                />
                <img
                    src={AUTH_BRAND_IMG_SRC}
                    alt={t('auth.signup.brand.alt')}
                    className="mt-6 w-full max-w-[112px] object-contain object-center sm:max-w-[179px]"
                    loading="lazy"
                    decoding="async"
                />
            </div>
        </div>
    );
}

interface SignUpResult {
    tenantId: string;
    slug: string;
    name: string;
}

export const TenantSignUp: React.FC = () => {
    const { t } = useLanguage();
    const [orgName, setOrgName] = useState('');

    const [adminEmail, setAdminEmail] = useState('');
    const [adminName, setAdminName] = useState('');
    const [password, setPassword] = useState('');

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [result, setResult] = useState<SignUpResult | null>(null);
    const signInUrl = typeof window !== 'undefined'
        ? `${window.location.origin}/signin`
        : '/signin';

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError('');
        try {
            const res = await api.createTenantSignUp({ orgName, adminEmail, adminName, password });
            setResult({ tenantId: res.tenantId, slug: res.slug, name: res.name });
        } catch (err: any) {
            setError(err?.message || t('auth.signup.error.createFailed'));
        } finally {
            setLoading(false);
        }
    };

    if (result) {
        return (
            <div className="flex min-h-screen min-h-[100dvh] flex-col bg-white lg:h-[100dvh] lg:max-h-[100dvh] lg:flex-row lg:items-stretch lg:overflow-hidden">
                <div className="order-1 flex min-h-0 w-full flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain p-4 sm:p-5 lg:order-1 lg:h-full lg:min-h-0 lg:min-w-0 lg:flex-1 lg:basis-0 lg:overflow-hidden lg:p-4 xl:p-6">
                    <div className="flex min-h-0 w-full flex-1 flex-col">
                    <div className="rounded-2xl bg-gray-50 px-6 py-10 sm:rounded-3xl sm:px-10 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-hidden lg:px-7 lg:py-4 xl:px-9 xl:py-5">
                        <div className="mx-auto flex w-full min-w-0 max-w-lg flex-col flex-1 min-h-0 pb-4 text-center lg:flex lg:min-h-0 lg:flex-1 lg:pb-2">
                            <div className="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto py-1">
                                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100 lg:mb-3 lg:h-12 lg:w-12">
                                    <CheckCircle2 size={32} className="text-green-600 lg:h-7 lg:w-7" />
                                </div>
                                <h2 className="mb-2 text-2xl font-bold text-gray-800 lg:text-xl">{t('auth.signup.success.title')}</h2>
                                <p className="mb-4 text-gray-500 lg:mb-3 lg:text-sm">
                                    {t('auth.signup.success.intro')}{' '}
                                    <strong>{result.name}</strong>{' '}
                                    {t('auth.signup.success.outro')}
                                </p>
                                <a
                                    href={signInUrl}
                                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-6 py-3 lg:px-5 lg:py-2 font-medium text-white transition hover:bg-blue-700"
                                >
                                    {t('auth.signup.goToSignIn')} <ArrowRight size={18} />
                                </a>
                            </div>
                            <div className="mt-auto w-full shrink-0 space-y-3 border-t border-gray-200 pt-4 text-left lg:pt-3">
                                <AuthLegalFooterLinks />
                                <AuthLanguageDropdown />
                            </div>
                        </div>
                    </div>
                    </div>
                </div>
                <AuthSplitHeroVideo />
            </div>
        );
    }

    return (
        <div className="flex min-h-screen min-h-[100dvh] flex-col bg-white lg:h-[100dvh] lg:max-h-[100dvh] lg:flex-row lg:items-stretch lg:overflow-hidden">
            <div className="order-1 flex min-h-0 w-full flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain p-4 sm:p-5 lg:order-1 lg:h-full lg:min-h-0 lg:min-w-0 lg:flex-1 lg:basis-0 lg:overflow-hidden lg:p-4 xl:p-6">
                <div className="flex min-h-0 w-full flex-1 flex-col">
                <div className="rounded-2xl bg-gray-50 px-6 py-10 sm:rounded-3xl sm:px-10 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-hidden lg:px-7 lg:py-4 xl:px-9 xl:py-5">
                    <div className="mx-auto flex w-full min-w-0 max-w-lg flex-col flex-1 min-h-0 pb-4 lg:flex lg:min-h-0 lg:flex-1 lg:pb-2">
                        <div className="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto py-1">
                        <div className="mb-6 text-center lg:mb-3">
                            <img
                                src="/res/favicon.png"
                                alt=""
                                className="mx-auto mb-4 h-14 w-14 lg:mb-2 lg:h-11 lg:w-11"
                            />
                            <h1 className="text-2xl font-bold text-gray-900 lg:text-xl">{t('auth.signup.title')}</h1>
                            <p className="mt-1 text-sm text-gray-500 lg:text-xs">{t('auth.signup.subtitle')}</p>
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-4 lg:space-y-2.5">
                            {error && (
                                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 lg:py-2">
                                    {error}
                                </div>
                            )}

                            <div className="space-y-1">
                                <label className="block text-sm font-medium text-gray-700">{t('auth.signup.field.organization')}</label>
                                <div className="relative">
                                    <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                    <input
                                        type="text"
                                        required
                                        value={orgName}
                                        onChange={(e) => setOrgName(e.target.value)}
                                        className="w-full rounded-lg border border-gray-300 py-3 pl-10 pr-4 outline-none focus:border-blue-500 focus:ring-0 transition-colors lg:py-2"
                                        placeholder={t('auth.signup.placeholder.organization')}
                                    />
                                </div>
                            </div>

                            <hr className="border-gray-100 lg:my-0" />

                            <div className="space-y-1">
                                <label className="block text-sm font-medium text-gray-700">{t('auth.signup.field.adminEmail')}</label>
                                <div className="relative">
                                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                    <input
                                        type="email"
                                        required
                                        value={adminEmail}
                                        onChange={(e) => setAdminEmail(e.target.value)}
                                        className="w-full rounded-lg border border-gray-300 py-3 pl-10 pr-4 outline-none focus:border-blue-500 focus:ring-0 transition-colors lg:py-2"
                                        placeholder={t('auth.field.email.placeholder')}
                                    />
                                </div>
                            </div>

                            <div className="space-y-1">
                                <label className="block text-sm font-medium text-gray-700">{t('auth.signup.field.yourName')}</label>
                                <div className="relative">
                                    <User className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                    <input
                                        type="text"
                                        value={adminName}
                                        onChange={(e) => setAdminName(e.target.value)}
                                        className="w-full rounded-lg border border-gray-300 py-3 pl-10 pr-4 outline-none focus:border-blue-500 focus:ring-0 transition-colors lg:py-2"
                                        placeholder={t('auth.signup.placeholder.yourName')}
                                    />
                                </div>
                            </div>

                            <div className="space-y-1">
                                <label className="block text-sm font-medium text-gray-700">
                                    {t('auth.signup.field.password')}{' '}
                                    <span className="font-normal text-gray-400">{t('auth.signup.field.password.hint')}</span>
                                </label>
                                <div className="relative">
                                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                    <input
                                        type="password"
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        className="w-full rounded-lg border border-gray-300 py-3 pl-10 pr-4 outline-none focus:border-blue-500 focus:ring-0 transition-colors lg:py-2"
                                        placeholder={t('auth.signup.placeholder.password')}
                                        minLength={8}
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-3 lg:py-2 font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70"
                            >
                                {loading
                                    ? <Loader2 className="animate-spin" size={20} />
                                    : <><span>{t('auth.signup.submit')}</span> <ArrowRight size={18} /></>
                                }
                            </button>

                            <p className="text-center text-sm text-gray-500 lg:text-xs">
                                {t('auth.signup.alreadyHaveAccount')}{' '}
                                <a href="/signin" className="font-medium text-blue-600 hover:text-blue-700 hover:underline">{t('auth.button.signIn')}</a>
                            </p>
                        </form>
                        </div>

                        <div className="mt-auto w-full shrink-0 space-y-3 border-t border-gray-200 pt-4 lg:pt-3">
                            <AuthLegalFooterLinks />
                            <AuthLanguageDropdown />
                        </div>
                    </div>
                </div>
                </div>
            </div>
            <AuthSplitHeroVideo />
        </div>
    );
}
