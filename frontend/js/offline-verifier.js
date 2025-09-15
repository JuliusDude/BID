// js/offline-verifier.js - Offline Cryptographic Verification System
class OfflineVerifier {
    constructor() {
        this.version = '2.0.0';
        this.cache = new Map();
        this.verificationHistory = [];
        this.trustedIssuers = new Set();
        this.blacklistedAddresses = new Set();
    }

    // Initialize offline verifier
    async initialize() {
        console.log('🔒 Initializing offline verifier...');
        
        // Load cached data
        await this.loadCache();
        
        // Load trusted issuers
        await this.loadTrustedIssuers();
        
        // Load verification history
        this.loadVerificationHistory();
        
        console.log('✅ Offline verifier ready');
    }

    // Verify QR code data offline
    async verifyQRCode(qrData, options = {}) {
        const {
            requireTrustedIssuer = false,
            maxAge = 24 * 60 * 60 * 1000, // 24 hours
            skipExpiration = false
        } = options;

        console.log('🔍 Starting offline verification...');

        try {
            // Parse QR data
            const parsedData = this.parseQRData(qrData);
            if (!parsedData.success) {
                return this.createVerificationResult(false, parsedData.error);
            }

            const data = parsedData.data;

            // Basic validation
            const basicValidation = await this.performBasicValidation(data, { maxAge, skipExpiration });
            if (!basicValidation.valid) {
                return this.createVerificationResult(false, basicValidation.error, data);
            }

            // Cryptographic verification
            const cryptoVerification = await this.performCryptographicVerification(data);
            if (!cryptoVerification.valid) {
                return this.createVerificationResult(false, cryptoVerification.error, data);
            }

            // Issuer verification
            const issuerVerification = await this.performIssuerVerification(data, requireTrustedIssuer);
            if (!issuerVerification.valid) {
                return this.createVerificationResult(false, issuerVerification.error, data);
            }

            // Blacklist check
            const blacklistCheck = await this.performBlacklistCheck(data);
            if (!blacklistCheck.valid) {
                return this.createVerificationResult(false, blacklistCheck.error, data);
            }

            // Cache verification result
            await this.cacheVerificationResult(data, true);

            console.log('✅ Offline verification successful');
            return this.createVerificationResult(true, 'Verification successful', data, {
                cryptographicValid: cryptoVerification.details,
                issuerValid: issuerVerification.details,
                cachedData: this.getCachedBIDData(data.userAddress)
            });

        } catch (error) {
            console.error('❌ Offline verification failed:', error);
            return this.createVerificationResult(false, error.message);
        }
    }

    // Parse QR data with validation
    parseQRData(qrData) {
        try {
            let data;
            
            if (typeof qrData === 'string') {
                data = JSON.parse(qrData);
            } else if (typeof qrData === 'object') {
                data = qrData;
            } else {
                return { success: false, error: 'Invalid QR data format' };
            }

            // Check required fields
            const requiredFields = ['userAddress', 'bidHash', 'timestamp', 'signature'];
            const missingFields = requiredFields.filter(field => !data[field]);
            
            if (missingFields.length > 0) {
                return { 
                    success: false, 
                    error: `Missing required fields: ${missingFields.join(', ')}` 
                };
            }

            return { success: true, data };

        } catch (error) {
            return { success: false, error: 'Failed to parse QR data: ' + error.message };
        }
    }

    // Perform basic validation checks
    async performBasicValidation(data, options) {
        try {
            const { maxAge, skipExpiration } = options;

            // Check address format
            if (!this.isValidAddress(data.userAddress)) {
                return { valid: false, error: 'Invalid user address format' };
            }

            // Check timestamp validity
            if (!data.timestamp || isNaN(data.timestamp)) {
                return { valid: false, error: 'Invalid timestamp' };
            }

            // Check age limit
            const age = Date.now() - data.timestamp;
            if (age > maxAge) {
                return { valid: false, error: 'QR code is too old' };
            }

            // Check expiration (if not skipped)
            if (!skipExpiration && data.expiresAt && Date.now() > data.expiresAt) {
                return { valid: false, error: 'QR code has expired' };
            }

            // Check bid hash format
            if (!data.bidHash || typeof data.bidHash !== 'string' || data.bidHash.length < 10) {
                return { valid: false, error: 'Invalid BID hash format' };
            }

            // Check signature presence
            if (!data.signature || data.signature.length < 100) {
                return { valid: false, error: 'Invalid or missing signature' };
            }

            return { valid: true };

        } catch (error) {
            return { valid: false, error: 'Basic validation failed: ' + error.message };
        }
    }

    // Perform cryptographic verification
    async performCryptographicVerification(data) {
        try {
            // Reconstruct the signed message
            const messageData = {
                address: data.userAddress,
                bidHash: data.bidHash,
                timestamp: data.timestamp,
                expires: data.expiresAt,
                type: data.verificationType,
                nonce: data.nonce
            };

            const message = JSON.stringify(messageData);

            // Verify signature using ethers.js
            let recoveredAddress;
            try {
                recoveredAddress = ethers.utils.verifyMessage(message, data.signature);
            } catch (error) {
                return { 
                    valid: false, 
                    error: 'Signature verification failed: ' + error.message 
                };
            }

            // Check if recovered address matches
            const addressMatch = recoveredAddress.toLowerCase() === data.userAddress.toLowerCase();
            
            if (!addressMatch) {
                return {
                    valid: false,
                    error: 'Signature does not match user address',
                    details: {
                        recovered: recoveredAddress,
                        expected: data.userAddress
                    }
                };
            }

            return {
                valid: true,
                details: {
                    signatureValid: true,
                    recoveredAddress: recoveredAddress,
                    addressMatch: true,
                    messageHash: ethers.utils.keccak256(ethers.utils.toUtf8Bytes(message))
                }
            };

        } catch (error) {
            return { 
                valid: false, 
                error: 'Cryptographic verification failed: ' + error.message 
            };
        }
    }

    // Perform issuer verification
    async performIssuerVerification(data, requireTrusted = false) {
        try {
            // Check if issuer is provided
            if (!data.issuer || !this.isValidAddress(data.issuer)) {
                if (requireTrusted) {
                    return { valid: false, error: 'Invalid or missing issuer address' };
                } else {
                    // If not requiring trusted issuer, just warn
                    console.warn('⚠️ Issuer address not provided or invalid');
                }
            }

            // Check against trusted issuers if required
            if (requireTrusted && data.issuer) {
                const isTrusted = this.trustedIssuers.has(data.issuer.toLowerCase());
                if (!isTrusted) {
                    return { 
                        valid: false, 
                        error: 'Issuer not in trusted list',
                        details: { issuer: data.issuer, trusted: false }
                    };
                }
            }

            // Get cached issuer information
            const issuerInfo = this.getCachedIssuerInfo(data.issuer);

            return {
                valid: true,
                details: {
                    issuer: data.issuer,
                    trusted: this.trustedIssuers.has(data.issuer?.toLowerCase()),
                    cached: !!issuerInfo,
                    info: issuerInfo
                }
            };

        } catch (error) {
            return { 
                valid: false, 
                error: 'Issuer verification failed: ' + error.message 
            };
        }
    }

    // Perform blacklist check
    async performBlacklistCheck(data) {
        try {
            // Check user address
            if (this.blacklistedAddresses.has(data.userAddress.toLowerCase())) {
                return { 
                    valid: false, 
                    error: 'User address is blacklisted',
                    details: { address: data.userAddress, reason: 'User blacklisted' }
                };
            }

            // Check issuer address if present
            if (data.issuer && this.blacklistedAddresses.has(data.issuer.toLowerCase())) {
                return { 
                    valid: false, 
                    error: 'Issuer address is blacklisted',
                    details: { address: data.issuer, reason: 'Issuer blacklisted' }
                };
            }

            return { valid: true };

        } catch (error) {
            return { 
                valid: false, 
                error: 'Blacklist check failed: ' + error.message 
            };
        }
    }

    // Create standardized verification result
    createVerificationResult(isValid, message, data = null, details = {}) {
        const result = {
            valid: isValid,
            message: message,
            timestamp: Date.now(),
            offline: !navigator.onLine,
            version: this.version,
            ...details
        };

        if (data) {
            result.qrData = data;
            result.userAddress = data.userAddress;
            result.verificationType = data.verificationType || 'identity';
            result.purpose = data.purpose || 'General verification';
        }

        // Add to history
        this.addToHistory(result);

        return result;
    }

    // Cache verification result
    async cacheVerificationResult(data, isValid) {
        try {
            const cacheKey = `verification_${data.userAddress}_${data.timestamp}`;
            const cacheData = {
                userAddress: data.userAddress,
                bidHash: data.bidHash,
                issuer: data.issuer,
                timestamp: data.timestamp,
                isValid: isValid,
                verificationType: data.verificationType,
                cachedAt: Date.now()
            };

            this.cache.set(cacheKey, cacheData);

            // Persist to localStorage
            this.saveCache();

        } catch (error) {
            console.warn('Failed to cache verification result:', error);
        }
    }

    // Load cache from localStorage
    async loadCache() {
        try {
            const cachedData = localStorage.getItem('bidOfflineCache');
            if (cachedData) {
                const parsed = JSON.parse(cachedData);
                this.cache = new Map(parsed);
                console.log('📦 Loaded', this.cache.size, 'cached items');
            }
        } catch (error) {
            console.warn('Failed to load cache:', error);
        }
    }

    // Save cache to localStorage
    saveCache() {
        try {
            const cacheArray = Array.from(this.cache.entries());
            localStorage.setItem('bidOfflineCache', JSON.stringify(cacheArray));
        } catch (error) {
            console.warn('Failed to save cache:', error);
        }
    }

    // Load trusted issuers
    async loadTrustedIssuers() {
        try {
            // Default trusted issuers (government addresses)
            const defaultTrusted = [
                '0x1234567890123456789012345678901234567890', // Example government address
            ];

            // Load from localStorage
            const savedTrusted = localStorage.getItem('bidTrustedIssuers');
            let trustedList = defaultTrusted;
            
            if (savedTrusted) {
                const parsed = JSON.parse(savedTrusted);
                trustedList = [...defaultTrusted, ...parsed];
            }

            // Add to set (lowercase for case-insensitive comparison)
            trustedList.forEach(address => {
                this.trustedIssuers.add(address.toLowerCase());
            });

            console.log('🛡️ Loaded', this.trustedIssuers.size, 'trusted issuers');

        } catch (error) {
            console.warn('Failed to load trusted issuers:', error);
        }
    }

    // Add trusted issuer
    addTrustedIssuer(address) {
        if (this.isValidAddress(address)) {
            this.trustedIssuers.add(address.toLowerCase());
            this.saveTrustedIssuers();
            console.log('✅ Added trusted issuer:', address);
        }
    }

    // Remove trusted issuer
    removeTrustedIssuer(address) {
        if (this.trustedIssuers.has(address.toLowerCase())) {
            this.trustedIssuers.delete(address.toLowerCase());
            this.saveTrustedIssuers();
            console.log('❌ Removed trusted issuer:', address);
        }
    }

    // Save trusted issuers
    saveTrustedIssuers() {
        try {
            const trustedArray = Array.from(this.trustedIssuers);
            localStorage.setItem('bidTrustedIssuers', JSON.stringify(trustedArray));
        } catch (error) {
            console.warn('Failed to save trusted issuers:', error);
        }
    }

    // Load verification history
    loadVerificationHistory() {
        try {
            const saved = localStorage.getItem('bidVerificationHistory');
            if (saved) {
                this.verificationHistory = JSON.parse(saved);
                console.log('📚 Loaded', this.verificationHistory.length, 'verification records');
            }
        } catch (error) {
            console.warn('Failed to load verification history:', error);
        }
    }

    // Add to verification history
    addToHistory(result) {
        this.verificationHistory.unshift(result);
        
        // Keep only last 100 records
        if (this.verificationHistory.length > 100) {
            this.verificationHistory = this.verificationHistory.slice(0, 100);
        }

        // Save to localStorage
        try {
            localStorage.setItem('bidVerificationHistory', JSON.stringify(this.verificationHistory));
        } catch (error) {
            console.warn('Failed to save verification history:', error);
        }
    }

    // Get cached BID data
    getCachedBIDData(userAddress) {
        for (const [key, value] of this.cache) {
            if (value.userAddress.toLowerCase() === userAddress.toLowerCase()) {
                return value;
            }
        }
        return null;
    }

    // Get cached issuer info
    getCachedIssuerInfo(issuerAddress) {
        if (!issuerAddress) return null;
        
        for (const [key, value] of this.cache) {
            if (value.issuer && value.issuer.toLowerCase() === issuerAddress.toLowerCase()) {
                return {
                    address: value.issuer,
                    lastSeen: value.cachedAt,
                    bidCount: Array.from(this.cache.values()).filter(
                        v => v.issuer && v.issuer.toLowerCase() === issuerAddress.toLowerCase()
                    ).length
                };
            }
        }
        return null;
    }

    // Validate Ethereum address
    isValidAddress(address) {
        try {
            return ethers.utils.isAddress(address);
        } catch {
            return false;
        }
    }

    // Get verification statistics
    getVerificationStats() {
        const now = Date.now();
        const today = new Date().toDateString();
        const todayMs = new Date(today).getTime();

        return {
            total: this.verificationHistory.length,
            valid: this.verificationHistory.filter(v => v.valid).length,
            invalid: this.verificationHistory.filter(v => !v.valid).length,
            today: this.verificationHistory.filter(v => v.timestamp >= todayMs).length,
            cached: this.cache.size,
            trustedIssuers: this.trustedIssuers.size,
            lastVerification: this.verificationHistory.length > 0 ? 
                new Date(this.verificationHistory[0].timestamp) : null
        };
    }

    // Clear cache
    clearCache() {
        this.cache.clear();
        localStorage.removeItem('bidOfflineCache');
        console.log('🗑️ Cache cleared');
    }

    // Clear history
    clearHistory() {
        this.verificationHistory = [];
        localStorage.removeItem('bidVerificationHistory');
        console.log('🗑️ History cleared');
    }

    // Export verification data for backup
    exportData() {
        return {
            cache: Array.from(this.cache.entries()),
            history: this.verificationHistory,
            trustedIssuers: Array.from(this.trustedIssuers),
            exportedAt: Date.now(),
            version: this.version
        };
    }

    // Import verification data from backup
    async importData(data) {
        try {
            if (data.cache) {
                this.cache = new Map(data.cache);
                this.saveCache();
            }

            if (data.history) {
                this.verificationHistory = data.history;
                localStorage.setItem('bidVerificationHistory', JSON.stringify(this.verificationHistory));
            }

            if (data.trustedIssuers) {
                this.trustedIssuers = new Set(data.trustedIssuers);
                this.saveTrustedIssuers();
            }

            console.log('✅ Data imported successfully');
            return { success: true, message: 'Data imported successfully' };

        } catch (error) {
            console.error('❌ Data import failed:', error);
            return { success: false, error: error.message };
        }
    }
}

// Export for use in other scripts
if (typeof module !== 'undefined' && module.exports) {
    module.exports = OfflineVerifier;
} else {
    window.OfflineVerifier = OfflineVerifier;
}