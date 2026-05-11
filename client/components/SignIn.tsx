import React, { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../services/api';
import { useAuth } from '../contexts/useAuth';
import { Mail, ArrowRight, Lock, Loader2, CheckCircle2, Key, Eye, EyeOff } from 'lucide-react';
import { useLanguage } from '../contexts/useLanguage';
import { TenantSelector } from './auth/TenantSelector';
import { AuthLanguageDropdown } from './auth/AuthLanguageDropdown';
import { AuthLegalFooterLinks } from './auth/AuthLegalFooterLinks';
import type { TenantMembership } from '../types';

const SEND_CODE_TIMEOUT_MS = 15000;
const FEISHU_QR_SIZE_PX = 280;

// DEBUG mode: enabled when VITE_DEBUG_LOGIN is set to 'true'
const DEBUG_LOGIN_ENABLED = import.meta.env.VITE_DEBUG_LOGIN === 'true';

const withTimeout = async <T,>(promise: Promise<T>, timeoutMs: number): Promise<T> => {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
        const timeoutPromise = new Promise<never>((_, reject) => {
            timeoutId = setTimeout(() => {
                reject(new Error('SEND_CODE_TIMEOUT'));
            }, timeoutMs);
        });
        return await Promise.race([promise, timeoutPromise]);
    } finally {
        if (timeoutId) clearTimeout(timeoutId);
    }
};

let feishuQrSdkLoadPromise: Promise<void> | null = null;

/** Public asset; same clip as browser-extension hero (`autoplay` + `muted` required for autoplay policies). */
const SIGNIN_HERO_VIDEO_SRC = `${import.meta.env.BASE_URL}res/dsphere-black.mp4`;
const SIGNIN_BRAND_IMG_SRC = `${import.meta.env.BASE_URL}res/dsphere-brand.svg`;

function loadExternalScriptOnce(url: string): Promise<void> {
    if (typeof window === 'undefined') return Promise.resolve();
    if ((window as unknown as { QRLogin?: unknown }).QRLogin) return Promise.resolve();
    if (!feishuQrSdkLoadPromise) {
        feishuQrSdkLoadPromise = new Promise<void>((resolve, reject) => {
            const s = document.createElement('script');
            s.src = url;
            s.async = true;
            s.onload = () => resolve();
            s.onerror = () => {
                feishuQrSdkLoadPromise = null;
                reject(new Error('Failed to load Feishu QR SDK'));
            };
            document.body.appendChild(s);
        });
    }
    return feishuQrSdkLoadPromise;
}

const SignIn: React.FC = () => {
    const { login } = useAuth();
    const { t } = useLanguage();
    const [authMethod, setAuthMethod] = useState<'OTP' | 'PASSWORD' | 'FEISHU'>('OTP');
    /** 飞书选项拉取到后默认切到飞书一次，避免首屏 OTP 再闪切（仅首次） */
    const feishuDefaultAppliedRef = useRef(false);
    const [step, setStep] = useState<'EMAIL' | 'CODE'>('EMAIL');

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [code, setCode] = useState('');

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Multi-tenant: pending tenant selection state
    const [pendingTenantToken, setPendingTenantToken] = useState<string | null>(null);
    const [pendingTenants, setPendingTenants] = useState<TenantMembership[]>([]);

    const [qrLoading, setQrLoading] = useState(false);
    const [qrError, setQrError] = useState<string | null>(null);
    /** 集成页开启飞书扫码且已配置 app 凭证时为 true；未拉取前为 null，不展示飞书 Tab */
    const [feishuQrLoginAllowed, setFeishuQrLoginAllowed] = useState<boolean | null>(null);

    /** 飞书 QRLogin 返回的校验方法与 goto，用于 postMessage 里拼接 tmp_code 并整页跳转（官方必填步骤） */
    const feishuQrCtxRef = useRef<{
        gotoUrl: string;
        qrLoginObj: {
            matchOrigin: (origin: string) => boolean;
            matchData: (data: unknown) => boolean;
        };
    } | null>(null);

    /** OAuth 回调失败时带 ?feishu_oauth_err= 回到本站，展示后从地址栏去掉 */
    useEffect(() => {
        try {
            const params = new URLSearchParams(window.location.search);
            const err = params.get('feishu_oauth_err');
            if (!err) return;
            setQrError(decodeURIComponent(err));
            params.delete('feishu_oauth_err');
            const q = params.toString();
            const next = `${window.location.pathname}${q ? `?${q}` : ''}${window.location.hash || ''}`;
            window.history.replaceState({}, '', next);
        } catch {
            /* ignore */
        }
    }, []);

    useEffect(() => {
        void api
            .getFeishuLoginOptions()
            .then((o) => setFeishuQrLoginAllowed(o.feishuQrLoginEnabled))
            .catch(() => setFeishuQrLoginAllowed(false));
    }, []);

    useEffect(() => {
        if (feishuQrLoginAllowed !== true || feishuDefaultAppliedRef.current) return;
        feishuDefaultAppliedRef.current = true;
        setAuthMethod('FEISHU');
    }, [feishuQrLoginAllowed]);

    useEffect(() => {
        if (feishuQrLoginAllowed === false && authMethod === 'FEISHU') {
            setAuthMethod('OTP');
        }
    }, [feishuQrLoginAllowed, authMethod]);

    /**
     * 扫码并在飞书 App 内确认后，SDK 通过 postMessage 下发 tmp_code；必须拼到 goto 上再跳转，
     * 否则不会进入 OAuth 302 → redirect_uri（见飞书「二维码 SDK 接入文档」）。
     */
    useEffect(() => {
        if (authMethod !== 'FEISHU') {
            feishuQrCtxRef.current = null;
            return;
        }
        const handleMessage = (event: MessageEvent) => {
            const ctx = feishuQrCtxRef.current;
            if (!ctx) return;
            const { gotoUrl, qrLoginObj } = ctx;
            if (!qrLoginObj.matchOrigin(event.origin) || !qrLoginObj.matchData(event.data)) {
                return;
            }
            const raw = event.data as { tmp_code?: string };
            const tmpCode = raw?.tmp_code;
            if (!tmpCode) return;
            const sep = gotoUrl.includes('?') ? '&' : '?';
            window.location.href = `${gotoUrl}${sep}tmp_code=${encodeURIComponent(String(tmpCode))}`;
        };
        window.addEventListener('message', handleMessage, false);
        return () => window.removeEventListener('message', handleMessage, false);
    }, [authMethod]);

    const loadFeishuQr = useCallback(async () => {
        setQrError(null);
        setQrLoading(true);
        const el = document.getElementById('feishu-qr-container');
        if (el) el.innerHTML = '';
        try {
            const boot = await api.getFeishuQrBootstrap();
            await loadExternalScriptOnce(boot.sdkUrl);
            const QRLogin = (window as unknown as { QRLogin?: (opts: Record<string, string>) => void }).QRLogin;
            if (typeof QRLogin !== 'function') {
                throw new Error('Feishu QR SDK did not expose QRLogin');
            }
            // 确保 #feishu-qr-container 已挂载（与 qrLoading 遮罩并存，不可在加载时卸载容器）
            await new Promise<void>((resolve) => {
                requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
            });
            const host = document.getElementById('feishu-qr-container');
            if (!host) {
                throw new Error('Feishu QR container not in DOM');
            }
            host.innerHTML = '';
            const QRLoginFn = QRLogin as (opts: Record<string, string>) => {
                matchOrigin: (origin: string) => boolean;
                matchData: (data: unknown) => boolean;
            };
            const qrLoginObj = QRLoginFn({
                id: 'feishu-qr-container',
                goto: boot.gotoUrl,
                width: String(FEISHU_QR_SIZE_PX),
                height: String(FEISHU_QR_SIZE_PX)
            });
            // SDK 注入 iframe 时会带内部滚动，强制统一尺寸避免二维码区出现双滚动条。
            const iframe = host.querySelector('iframe');
            if (iframe) {
                iframe.setAttribute('scrolling', 'no');
                iframe.style.width = '100%';
                iframe.style.height = '100%';
                iframe.style.border = '0';
                iframe.style.overflow = 'hidden';
                iframe.style.display = 'block';
            }
            if (
                !qrLoginObj ||
                typeof qrLoginObj.matchOrigin !== 'function' ||
                typeof qrLoginObj.matchData !== 'function'
            ) {
                throw new Error('Feishu QR SDK did not return matchOrigin/matchData');
            }
            feishuQrCtxRef.current = {
                gotoUrl: boot.gotoUrl,
                qrLoginObj
            };
        } catch (err: unknown) {
            const e = err as { status?: number; message?: string };
            const msg =
                e?.status === 503
                    ? t('auth.feishu.error.config')
                    : e?.message || t('auth.feishu.error.generic');
            setQrError(msg);
            feishuQrCtxRef.current = null;
        } finally {
            setQrLoading(false);
        }
    }, [t]);

    useEffect(() => {
        if (authMethod !== 'FEISHU' || !feishuQrLoginAllowed) {
            return;
        }
        void loadFeishuQr();
    }, [authMethod, loadFeishuQr, feishuQrLoginAllowed]);

    const handleSendCode = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            localStorage.removeItem('dsphere_demo_mode');
            await withTimeout(api.sendLoginCode(email), SEND_CODE_TIMEOUT_MS);
            setStep('CODE');
        } catch (err: any) {
            if (err?.message === 'SEND_CODE_TIMEOUT') {
                setError('Request timed out while sending code. Please check your network and try again.');
                return;
            }
            setError(err.message || t('auth.error.sendCode'));
        } finally {
            setLoading(false);
        }
    };

    const handleAuthResponse = (response: any) => {
        if (response?.requiresTenantSelection) {
            setPendingTenantToken(response.tenantSelectionToken);
            setPendingTenants(response.tenants || []);
        } else {
            login(response);
        }
    };

    const handleVerifyCode = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            localStorage.removeItem('dsphere_demo_mode');
            const response = await api.verifyLoginCode(email, code);
            handleAuthResponse(response);
        } catch (err: any) {
            setError(err.message || t('auth.error.invalidCode'));
        } finally {
            setLoading(false);
        }
    };

    const handlePasswordLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            localStorage.removeItem('dsphere_demo_mode');
            const response = await api.loginWithPassword(email, password);
            handleAuthResponse(response);
        } catch (err: any) {
            setError(err.message || t('auth.error.invalidCredentials'));
        } finally {
            setLoading(false);
        }
    };

    // DEBUG: bypass login - directly login without password/code
    const handleDebugLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            localStorage.removeItem('dsphere_demo_mode');
            const response = await api.bypassVerify(email);
            handleAuthResponse(response);
        } catch (err: any) {
            setError(err.message || 'Debug login failed');
        } finally {
            setLoading(false);
        }
    };


    return (
        <div className="flex min-h-screen min-h-[100dvh] flex-col bg-white lg:h-[100dvh] lg:max-h-[100dvh] lg:flex-row lg:items-stretch lg:overflow-hidden">
            {/* Left: scrolls inside viewport on lg; stacks naturally on small screens */}
            <div className="order-1 flex min-h-0 w-full flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain p-4 sm:p-5 lg:order-1 lg:h-full lg:min-h-0 lg:min-w-0 lg:flex-1 lg:basis-0 lg:overflow-hidden lg:p-4 xl:p-6">
                <div className="flex min-h-0 w-full flex-1 flex-col">
                <div className="rounded-2xl bg-gray-50 px-6 py-10 sm:rounded-3xl sm:px-10 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-hidden lg:px-7 lg:py-4 xl:px-9 xl:py-5">
                    <div className="mx-auto flex w-full min-w-0 max-w-md flex-col flex-1 min-h-0 pb-4 lg:flex lg:min-h-0 lg:flex-1 lg:pb-2">
                        <div className="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto py-1">
                        <div className="mb-6 text-center lg:mb-3">
                            <img
                                src="/res/favicon.png"
                                alt=""
                                className="mx-auto mb-4 h-14 w-14 lg:mb-2 lg:h-11 lg:w-11"
                            />
                            <h1 className="text-2xl font-bold text-gray-900 lg:text-xl">{t('auth.title')}</h1>
                            <p className="mt-1 text-sm text-gray-500">{t('auth.subtitle')}</p>
                        </div>

                        {/* Tenant Selection Step */}
                        {pendingTenantToken && pendingTenants.length > 0 && (
                            <TenantSelector
                                tenants={pendingTenants}
                                pendingToken={pendingTenantToken}
                                onSuccess={(user) => {
                                    setPendingTenantToken(null);
                                    setPendingTenants([]);
                                    login(user);
                                }}
                                onError={(msg) => setError(msg)}
                            />
                        )}

                    {/* Auth Method Tabs + Forms (hidden while selecting tenant) */}
                    {!pendingTenantToken && <>

                    {/* DEBUG Login - Only shown when VITE_DEBUG_LOGIN=true */}
                    {DEBUG_LOGIN_ENABLED && (
                        <div className="mb-4 p-4 bg-yellow-50 border-2 border-yellow-300 rounded-xl">
                            <div className="flex items-center gap-2 mb-3">
                                <span className="bg-yellow-400 text-yellow-900 text-xs font-bold px-2 py-0.5 rounded">DEBUG</span>
                                <span className="text-sm font-medium text-yellow-800">Direct Login (No Password)</span>
                            </div>
                            <form onSubmit={handleDebugLogin} className="space-y-3">
                                <div>
                                    <input
                                        type="email"
                                        required
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        className="w-full px-4 py-2 border border-yellow-300 rounded-lg focus:border-yellow-500 focus:ring-0 outline-none transition-colors text-sm"
                                        placeholder="Enter email to login"
                                        data-testid="debug-email-input"
                                    />
                                </div>
                                {error && (
                                    <div className="text-sm text-red-600 bg-red-50 p-2 rounded">{error}</div>
                                )}
                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full py-2 bg-yellow-500 text-white rounded-lg font-medium hover:bg-yellow-600 transition-colors disabled:opacity-60 disabled:cursor-not-allowed text-sm"
                                    data-testid="debug-login-btn"
                                >
                                    {loading ? <><Loader2 className="animate-spin inline" size={16} /> Logging in...</> : 'DEBUG: Direct Login'}
                                </button>
                            </form>
                            <p className="text-xs text-yellow-600 mt-2">Skips password/code verification. Use any email.</p>
                        </div>
                    )}

                    <div className="flex bg-gray-100 p-1 rounded-lg mb-4 gap-0.5 lg:mb-2">
                        <button
                            type="button"
                            onClick={() => { setAuthMethod('OTP'); setStep('EMAIL'); setError(null); }}
                            className={`flex-1 py-2 lg:py-1.5 text-xs sm:text-sm font-medium rounded-md transition-all ${authMethod === 'OTP' ? 'bg-white shadow text-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
                        >
                            {t('auth.login.otp')}
                        </button>
                        <button
                            type="button"
                            onClick={() => { setAuthMethod('PASSWORD'); setError(null); }}
                            className={`flex-1 py-2 lg:py-1.5 text-xs sm:text-sm font-medium rounded-md transition-all ${authMethod === 'PASSWORD' ? 'bg-white shadow text-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
                        >
                            {t('auth.login.password')}
                        </button>
                        {feishuQrLoginAllowed === true && (
                            <button
                                type="button"
                                onClick={() => { setAuthMethod('FEISHU'); setError(null); }}
                                className={`flex-1 py-2 lg:py-1.5 text-xs sm:text-sm font-medium rounded-md transition-all ${authMethod === 'FEISHU' ? 'bg-white shadow text-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
                            >
                                {t('auth.login.feishu')}
                            </button>
                        )}
                    </div>

                    {error && (
                        <div className="mb-4 bg-red-50 border border-red-200 text-red-600 text-sm p-3 rounded-lg flex items-start gap-2 lg:mb-2 lg:py-2">
                            <span className="mt-0.5">⚠️</span>
                            {error}
                        </div>
                    )}

                    {authMethod === 'FEISHU' && (
                        <div className="space-y-5">
                            <div className="text-center mb-4">
                                <h2 className="text-xl font-semibold text-gray-800">{t('auth.feishu.title')}</h2>
                                <p className="text-sm text-gray-500 mt-1">{t('auth.feishu.hint')}</p>
                            </div>
                            {qrError && (
                                <div className="bg-red-50 border border-red-200 text-red-600 text-sm p-3 rounded-lg">{qrError}</div>
                            )}
                            <div className="relative flex flex-col items-center justify-center border border-gray-200 rounded-xl bg-gray-50 p-5">
                                {qrLoading && (
                                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-xl bg-gray-50/95">
                                        <Loader2 className="animate-spin text-indigo-500" size={36} />
                                    </div>
                                )}
                                {!qrError && (
                                    <>
                                        <div
                                            id="feishu-qr-container"
                                            className="flex aspect-square w-full max-w-[280px] items-center justify-center overflow-hidden rounded-lg border border-gray-100 bg-white"
                                        />
                                        <p className="text-xs text-gray-400 mt-3 text-center max-w-xs">
                                            {t('auth.feishu.oauthHint')}
                                        </p>
                                    </>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => void loadFeishuQr()}
                                disabled={qrLoading}
                                className="w-full py-2.5 text-sm font-medium border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                            >
                                {t('auth.feishu.refresh')}
                            </button>
                        </div>
                    )}

                    {authMethod === 'OTP' && (
                        step === 'EMAIL' ? (
                            <form onSubmit={handleSendCode} className="space-y-4 lg:space-y-3">
                                <div className="text-center mb-4 lg:mb-2">
                                    <h2 className="text-xl font-semibold text-gray-800 lg:text-lg">{t('auth.welcome')}</h2>
                                    <p className="text-sm text-gray-500 mt-1">{t('auth.welcome.desc')}</p>
                                </div>

                                <div className="space-y-2">
                                    <label className="text-sm font-medium text-gray-700">{t('auth.field.email')}</label>
                                    <div className="relative">
                                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                        <input
                                            type="email"
                                            required
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            className="w-full pl-10 pr-4 py-3 lg:py-2 border border-gray-300 rounded-lg focus:border-blue-500 focus:ring-0 outline-none transition-colors"
                                            placeholder={t('auth.field.email.placeholder')}
                                            data-testid="email-input"
                                        />
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full bg-blue-600 text-white py-3 lg:py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                                    data-testid="send-code-btn"
                                >
                                    {loading ? <Loader2 className="animate-spin" size={20} /> : <>{t('auth.button.continue')} <ArrowRight size={18} /></>}
                                </button>
                            </form>
                        ) : (
                            <form onSubmit={handleVerifyCode} className="space-y-4 lg:space-y-3">
                                <div className="text-center mb-4 lg:mb-2">
                                    <div className="inline-flex items-center justify-center w-12 h-12 lg:h-10 lg:w-10 bg-green-100 text-green-600 rounded-full mb-3 lg:mb-2">
                                        <Mail size={24} className="lg:w-[1.15rem] lg:h-[1.15rem]" />
                                    </div>
                                    <h2 className="text-xl font-semibold text-gray-800 lg:text-lg">{t('auth.verify.title')}</h2>
                                    <p className="text-sm text-gray-500 mt-1">{t('auth.verify.desc')} <span className="font-medium text-gray-700">{email}</span></p>
                                </div>

                                <div className="space-y-2">
                                    <label className="text-sm font-medium text-gray-700">{t('auth.field.code')}</label>
                                    <div className="relative">
                                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                        <input
                                            type="text"
                                            required
                                            value={code}
                                            onChange={(e) => setCode(e.target.value)}
                                            className="w-full pl-10 pr-4 py-3 lg:py-2 border border-gray-300 rounded-lg focus:border-blue-500 focus:ring-0 outline-none transition-colors tracking-widest text-lg lg:text-base"
                                            placeholder="123456"
                                            maxLength={6}
                                            data-testid="otp-input"
                                        />
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full bg-blue-600 text-white py-3 lg:py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                                    data-testid="verify-btn"
                                >
                                    {loading ? <Loader2 className="animate-spin" size={20} /> : <>{t('auth.button.verify')} <CheckCircle2 size={18} /></>}
                                </button>

                                <button
                                    type="button"
                                    onClick={() => { setStep('EMAIL'); setError(null); }}
                                    className="w-full text-sm text-gray-500 hover:text-gray-700 mt-2"
                                >
                                    {t('auth.button.useDifferentEmail')}
                                </button>
                            </form>
                        )
                    )}

                    {authMethod === 'PASSWORD' && (
                        <form onSubmit={handlePasswordLogin} className="space-y-4 lg:space-y-3">
                            <div className="text-center mb-4 lg:mb-2">
                                <h2 className="text-xl font-semibold text-gray-800 lg:text-lg">{t('auth.password.title')}</h2>
                                <p className="text-sm text-gray-500 mt-1">{t('auth.password.desc')}</p>
                            </div>

                            <div className="space-y-3 lg:space-y-2">
                                <div className="space-y-1">
                                    <label className="text-sm font-medium text-gray-700">{t('auth.field.email')}</label>
                                    <div className="relative">
                                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                        <input
                                            type="email"
                                            required
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            className="w-full pl-10 pr-4 py-3 lg:py-2 border border-gray-300 rounded-lg focus:border-blue-500 focus:ring-0 outline-none transition-colors"
                                            placeholder={t('auth.field.email.placeholder')}
                                        />
                                    </div>
                                </div>
                                <div className="space-y-1">
                                    <label className="text-sm font-medium text-gray-700">{t('auth.field.password')}</label>
                                    <div className="relative">
                                        <Key className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                        <input
                                            type={showPassword ? 'text' : 'password'}
                                            required
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            className="w-full pl-10 pr-11 py-3 lg:py-2 border border-gray-300 rounded-lg focus:border-blue-500 focus:ring-0 outline-none transition-colors"
                                            placeholder="••••••••"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword((v) => !v)}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                                            aria-label={showPassword ? t('auth.password.hide') : t('auth.password.show')}
                                            title={showPassword ? t('auth.password.hide') : t('auth.password.show')}
                                        >
                                            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full bg-blue-600 text-white py-3 lg:py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                            >
                                {loading ? <Loader2 className="animate-spin" size={20} /> : <>{t('auth.button.signIn')} <ArrowRight size={18} /></>}
                            </button>
                        </form>
                    )}
                    </>}

                        <div className="mt-5 text-center text-sm text-gray-500 lg:mt-3 lg:text-xs">
                            {t('auth.signup.prompt')}{' '}
                            <a href="/signup" className="font-medium text-blue-600 hover:text-blue-700 hover:underline">
                                {t('auth.signup.link')}
                            </a>
                        </div>
                        </div>

                        <div className="mt-auto w-full shrink-0 space-y-3 border-t border-gray-200 pt-4 lg:pt-3">
                            <AuthLegalFooterLinks />
                            <AuthLanguageDropdown />
                        </div>
                    </div>
                </div>
                </div>
            </div>

            {/* Right: fills remaining viewport height on lg */}
            <div className="order-2 flex min-h-0 w-full flex-col p-4 sm:p-5 lg:order-2 lg:h-full lg:min-h-0 lg:min-w-0 lg:flex-1 lg:basis-0 lg:overflow-hidden lg:p-4 xl:p-6">
                <div className="flex min-h-[min(40vh,320px)] w-full min-w-0 flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl bg-black px-6 py-8 sm:min-h-0 sm:rounded-3xl sm:px-8 xl:px-12 lg:min-h-0">
                    <video
                        className="block h-auto w-full max-w-lg"
                        src={SIGNIN_HERO_VIDEO_SRC}
                        autoPlay
                        loop
                        muted
                        playsInline
                        preload="metadata"
                        aria-hidden
                    />
                    <img
                        src={SIGNIN_BRAND_IMG_SRC}
                        alt="dsphere"
                        className="mt-6 w-full max-w-[112px] object-contain object-center sm:max-w-[179px]"
                        loading="lazy"
                        decoding="async"
                    />
                </div>
            </div>
        </div>
    );
};

export default SignIn;
