# Release acceptance

Android 0.1.90 (versionCode 92): signed artifact only after browser and actual editor-to-client fixture gates. Source uses the already-approved Android package/signing identity. No recipe publication. PWA production remains blocked pending migration of deliberately disabled family transport to its real supported API and separate acceptance. HA release must use normal private-volume upgrade; marker remains false until installed compatible clients are verified. No GitHub PAT is needed for these checks.
