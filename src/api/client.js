/**
 * client.js
 * Centralized API client for SRR Academy Portal (JSON, multipart uploads, and file downloads).
 */

const rawApiUrl = import.meta.env.VITE_API_URL || '';
const BASE_URL = rawApiUrl.endsWith('/') ? rawApiUrl.slice(0, -1) : rawApiUrl;

function getLoginPathForCachedUser() {
    try {
        const cached = JSON.parse(localStorage.getItem('srr_user') || 'null');
        if (cached?.role === 'admin') return '/login/admin';
        if (cached?.role === 'teacher') return '/login/teacher';
        if (cached?.role === 'reception' || cached?.role === 'receptionist') return '/login/reception';
    } catch {
        // ignore parse errors
    }
    return '/login/student';
}

function handleUnauthorized() {
    const loginPath = getLoginPathForCachedUser();
    localStorage.removeItem('srr_token');
    localStorage.removeItem('srr_user');
    window.dispatchEvent(new CustomEvent('auth:unauthorized', { detail: { expired: true } }));
    if (!window.location.pathname.startsWith('/login') && !window.location.pathname.startsWith('/forgot-password')) {
        window.location.href = `${loginPath}?expired=1`;
    }
}

export async function apiRequest(endpoint, options = {}) {
    const token = localStorage.getItem('srr_token');
    const isFormData = options.body instanceof FormData;

    const headers = {
        ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
        ...(options.headers || {}),
    };

    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const url = `${BASE_URL}${endpoint}`;
    const response = await fetch(url, { ...options, headers });

    if (response.status === 401) {
        handleUnauthorized();
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.message || `Request failed with status ${response.status}`);
    }

    return data;
}

export async function apiDownload(endpoint, fallbackFilename = 'download') {
    const token = localStorage.getItem('srr_token');
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const response = await fetch(`${BASE_URL}${endpoint}`, { method: 'GET', headers });

    if (response.status === 401) {
        handleUnauthorized();
        throw new Error('Unauthorized');
    }
    if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.message || `Download failed (${response.status})`);
    }

    const blob = await response.blob();
    const disposition = response.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match ? match[1] : fallbackFilename;

    const link = document.createElement('a');
    const blobUrl = URL.createObjectURL(blob);
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

export const api = {
    get: (endpoint, options) => apiRequest(endpoint, { ...options, method: 'GET' }),
    post: (endpoint, body, options) =>
        apiRequest(endpoint, {
            ...options,
            method: 'POST',
            body: body instanceof FormData ? body : JSON.stringify(body),
        }),
    patch: (endpoint, body, options) =>
        apiRequest(endpoint, {
            ...options,
            method: 'PATCH',
            body: body instanceof FormData ? body : JSON.stringify(body),
        }),
    put: (endpoint, body, options) =>
        apiRequest(endpoint, {
            ...options,
            method: 'PUT',
            body: body instanceof FormData ? body : JSON.stringify(body),
        }),
    delete: (endpoint, options) => apiRequest(endpoint, { ...options, method: 'DELETE' }),
    upload: (endpoint, formData, options) =>
        apiRequest(endpoint, { ...options, method: 'POST', body: formData }),
    download: apiDownload,
};

export default api;
