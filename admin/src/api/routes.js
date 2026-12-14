import apiClient from './client.js';

export const getRoutes = (params) => apiClient.get('/routes', { params }).then((r) => r.data);
export const getRoute = (id) => apiClient.get(`/routes/${id}`).then((r) => r.data.data);
export const getRouteOptions = () => apiClient.get('/routes/meta/options').then((r) => r.data.data);
export const createRoute = (payload) => apiClient.post('/routes', payload).then((r) => r.data.data);
export const updateRoute = (id, payload) => apiClient.put(`/routes/${id}`, payload).then((r) => r.data.data);
export const deleteRoute = (id) => apiClient.delete(`/routes/${id}`).then((r) => r.data);

// Stop audio: the recorded stop name played with rings (generic ring if none).
export const getAudioSettings = () => apiClient.get('/routes/meta/audio').then((r) => r.data.data);
export const uploadStopAudio = (routeId, stopId, file) =>
  apiClient
    .put(`/routes/${routeId}/stops/${stopId}/audio`, file, { headers: { 'Content-Type': file.type || 'audio/mpeg' } })
    .then((r) => r.data.data);
export const deleteStopAudio = (routeId, stopId) => apiClient.delete(`/routes/${routeId}/stops/${stopId}/audio`).then((r) => r.data.data);

// Stops personnel suggested (Other organizations).
export const getStopSuggestions = (params) => apiClient.get('/stop-suggestions', { params }).then((r) => r.data);
export const approveStopSuggestion = (id, body) => apiClient.post(`/stop-suggestions/${id}/approve`, body || {}).then((r) => r.data);
export const rejectStopSuggestion = (id, reason) => apiClient.post(`/stop-suggestions/${id}/reject`, { reason }).then((r) => r.data);
