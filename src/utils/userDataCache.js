import {
  fetchWithCache,
  getCached,
  invalidateCache,
  setCached,
} from './apiCache.js';

const normalizeUserId = (userId) => (userId == null ? '' : String(userId));
const resumeMetadataKey = (userId) => `careerpath_resume_metadata_${normalizeUserId(userId)}`;
const hiddenApplicationsKey = (userId) =>
  `careerpath_hidden_applications_${normalizeUserId(userId)}`;

const getLocalStorage = () => {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch (error) {
    console.warn('Could not access local storage for hidden applications:', error);
    return null;
  }
};

export const getUserCachedData = (userId, key) => getCached(key, userId);

export const hasUserCachedData = (userId, key) => getCached(key, userId) !== undefined;

export const setUserCachedData = (userId, key, value) => setCached(key, value, userId);

export const loadUserCachedData = (userId, key, loader) =>
  fetchWithCache(key, loader, { userId });

export const invalidateUserDataCache = (userId, keys = null) =>
  invalidateCache(keys, userId);

export const clearUserDataCache = (userId) => {
  if (!normalizeUserId(userId)) return;
  invalidateCache(null, userId);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(resumeMetadataKey(userId));
    } catch (error) {
      console.warn('Could not clear cached resume metadata:', error);
    }
  }
};

export const getStoredResumeMetadata = (userId) => {
  const cached = getUserCachedData(userId, 'activeResumeMetadata');
  if (cached) return cached;

  if (typeof window === 'undefined' || !normalizeUserId(userId)) return null;

  try {
    const stored = JSON.parse(window.localStorage.getItem(resumeMetadataKey(userId)) || 'null');
    return stored && typeof stored.filename === 'string' ? stored : null;
  } catch (error) {
    console.warn('Could not read cached resume metadata:', error);
    return null;
  }
};

export const setStoredResumeMetadata = (userId, metadata) => {
  if (!normalizeUserId(userId)) return;
  setUserCachedData(userId, 'activeResumeMetadata', metadata);

  if (typeof window === 'undefined') return;
  try {
    if (metadata) {
      window.localStorage.setItem(resumeMetadataKey(userId), JSON.stringify(metadata));
    } else {
      window.localStorage.removeItem(resumeMetadataKey(userId));
    }
  } catch (error) {
    console.warn('Could not persist resume metadata:', error);
  }
};

export const getHiddenApplicationIds = (userId, storage = getLocalStorage()) => {
  if (!normalizeUserId(userId) || !storage) return [];

  try {
    const stored = JSON.parse(storage.getItem(hiddenApplicationsKey(userId)) || '[]');
    if (!Array.isArray(stored)) return [];
    return [...new Set(
      stored
        .filter((id) => typeof id === 'string' || typeof id === 'number')
        .map(String)
        .filter(Boolean),
    )];
  } catch (error) {
    console.warn('Could not read hidden application IDs:', error);
    return [];
  }
};

export const setHiddenApplicationIds = (userId, applicationIds, storage = getLocalStorage()) => {
  if (!normalizeUserId(userId)) {
    throw new Error('A user ID is required to persist hidden applications.');
  }
  if (!storage) throw new Error('Local storage is unavailable for hidden applications.');

  const ids = [...new Set(
    applicationIds
      .filter((id) => typeof id === 'string' || typeof id === 'number')
      .map(String)
      .filter(Boolean),
  )];
  try {
    storage.setItem(hiddenApplicationsKey(userId), JSON.stringify(ids));
  } catch (error) {
    console.warn('Could not persist hidden application IDs:', error);
    throw error;
  }
};
