// js/qr-generator.js - QR Code Generation with Cryptographic Verification
class QRGenerator {
    constructor() {
        this.version = '2.0.0';
        this.supportedTypes = [
            'identity', 
            'age', 
            'status'
        ];
    }

    // Generate QR code for BID verification
    async generateVerificationQR(options) {
        const {
            userAddress,
            bidData,
            signer,
            verificationType = 'identity',
            validityPeriod = 1800, // 30 minutes default
            purpose = '',
            includeMetadata = true
        } = options;

        try {
            console.log('🎯 Generating verification QR code...');

            // Validate inputs
            this.validateInputs(userAddress, bidData, signer, verificationType);

            // Create verification data
            const verificationData = await this.createVerificationData({
                userAddress,
                bidData,
                verificationType,
                validityPeriod,
                purpose,
                includeMetadata
            });

            // Sign the verification data
            const signature = await this.signVerificationData(verificationData, signer);
            verificationData.signature = signature;

            // Generate QR code
            const qrCodeData = await this.createQRCode(verificationData);

            console.log('✅ QR code generated successfully');
            return {
                success: true,
                qrCodeData,
                verificationData,
                metadata: {
                    type: verificationType,
                    validUntil: new Date(verificationData.expiresAt),
                    purpose: purpose || 'General verification',
                    size: JSON.stringify(verificationData).length
                }
            };

        } catch (error) {
            console.error('❌ QR generation failed:', error);
            throw error;
        }
    }

    // Validate input parameters
    validateInputs(userAddress, bidData, signer, verificationType) {
        if (!userAddress || !userAddress.startsWith('0x')) {
            throw new Error('Invalid user address');
        }

        if (!bidData || !bidData.hashedPersonalInfo) {
            throw new Error('Invalid BID data');
        }

        if (!signer) {
            throw new Error('Signer not provided');
        }

        if (!this.supportedTypes.includes(verificationType)) {
            throw new Error(`Unsupported verification type: ${verificationType}`);
        }
    }

    // Create verification data structure
    async createVerificationData(options) {
        const {
            userAddress,
            bidData,
            verificationType,
            validityPeriod,
            purpose,
            includeMetadata
        } = options;

        const now = Date.now();
        const expiresAt = now + (validityPeriod * 1000);

        const verificationData = {
            // Core identification
            userAddress: userAddress.toLowerCase(),
            bidHash: bidData.hashedPersonalInfo,
            issuer: bidData.issuer,
            
            // Temporal data
            timestamp: now,
            expiresAt: expiresAt,
            
            // Verification settings
            verificationType: verificationType,
            purpose: purpose || '',
            version: this.version,
            
            // Security features
            nonce: this.generateNonce(),
            chainId: 80002, // Polygon Amoy
            
            // Optional metadata
            ...(includeMetadata && {
                metadata: {
                    issuedAt: Number(bidData.timestamp) * 1000,
                    isValid: bidData.isValid,
                    metadataHash: bidData.metadataHash || '',
                    qrGeneratedBy: 'BID System v2.0.0'
                }
            })
        };

        return verificationData;
    }

    // Generate cryptographic nonce
    generateNonce() {
        const array = new Uint8Array(16);
        crypto.getRandomValues(array);
        return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
    }

    // Sign verification data
    async signVerificationData(verificationData, signer) {
        try {
            // Create signing message
            const signingData = {
                address: verificationData.userAddress,
                bidHash: verificationData.bidHash,
                timestamp: verificationData.timestamp,
                expires: verificationData.expiresAt,
                type: verificationData.verificationType,
                nonce: verificationData.nonce
            };

            const message = JSON.stringify(signingData);
            console.log('🔏 Signing verification data...');

            // Sign with wallet
            const signature = await signer.signMessage(message);
            
            // Verify signature locally
            const recoveredAddress = ethers.utils.verifyMessage(message, signature);
            if (recoveredAddress.toLowerCase() !== verificationData.userAddress) {
                throw new Error('Signature verification failed');
            }

            console.log('✅ Verification data signed and verified');
            return signature;

        } catch (error) {
            console.error('❌ Signing failed:', error);
            throw error;
        }
    }

    // Create QR code image
    async createQRCode(verificationData, options = {}) {
        const {
            size = 300,
            margin = 2,
            errorCorrectionLevel = 'M',
            darkColor = '#000000',
            lightColor = '#FFFFFF'
        } = options;

        try {
            // Convert data to JSON string
            const qrData = JSON.stringify(verificationData);
            
            // Check data size
            if (qrData.length > 2000) {
                console.warn('⚠️ QR data is large:', qrData.length, 'bytes');
            }

            // Generate QR code
            const qrOptions = {
                width: size,
                height: size,
                margin: margin,
                errorCorrectionLevel: errorCorrectionLevel,
                type: 'image/png',
                quality: 0.92,
                color: {
                    dark: darkColor,
                    light: lightColor
                }
            };

            // Create canvas or return data URL based on environment
            if (typeof document !== 'undefined') {
                const canvas = document.createElement('canvas');
                await QRCode.toCanvas(canvas, qrData, qrOptions);
                return {
                    canvas: canvas,
                    dataURL: canvas.toDataURL('image/png'),
                    data: qrData,
                    size: qrData.length
                };
            } else {
                // Node.js environment
                const dataURL = await QRCode.toDataURL(qrData, qrOptions);
                return {
                    dataURL: dataURL,
                    data: qrData,
                    size: qrData.length
                };
            }

        } catch (error) {
            console.error('❌ QR code creation failed:', error);
            throw error;
        }
    }

    // Generate emergency QR (quick 5-minute verification)
    async generateEmergencyQR(userAddress, bidData, signer) {
        return this.generateVerificationQR({
            userAddress,
            bidData,
            signer,
            verificationType: 'identity',
            validityPeriod: 300, // 5 minutes
            purpose: 'Emergency verification',
            includeMetadata: false // Smaller QR code
        });
    }

    // Generate age verification QR
    async generateAgeVerificationQR(userAddress, bidData, signer, minAge = 18) {
        return this.generateVerificationQR({
            userAddress,
            bidData,
            signer,
            verificationType: 'age',
            validityPeriod: 3600, // 1 hour
            purpose: `Age verification (${minAge}+)`,
            includeMetadata: true
        });
    }

    // Validate QR data structure
    validateQRData(qrData) {
        try {
            const data = typeof qrData === 'string' ? JSON.parse(qrData) : qrData;

            // Check required fields
            const requiredFields = [
                'userAddress',
                'bidHash', 
                'timestamp',
                'expiresAt',
                'signature',
                'version'
            ];

            for (const field of requiredFields) {
                if (!data[field]) {
                    return { valid: false, error: `Missing field: ${field}` };
                }
            }

            // Check expiration
            if (Date.now() > data.expiresAt) {
                return { valid: false, error: 'QR code has expired' };
            }

            // Check address format
            if (!data.userAddress.startsWith('0x') || data.userAddress.length !== 42) {
                return { valid: false, error: 'Invalid address format' };
            }

            // Check version compatibility
            if (data.version !== this.version) {
                console.warn('⚠️ Version mismatch:', data.version, 'vs', this.version);
            }

            return { valid: true, data: data };

        } catch (error) {
            return { valid: false, error: 'Invalid QR data format' };
        }
    }

    // Verify QR signature offline
    async verifyQRSignature(qrData) {
        try {
            const validation = this.validateQRData(qrData);
            if (!validation.valid) {
                return { valid: false, error: validation.error };
            }

            const data = validation.data;

            // Reconstruct signing message
            const signingData = {
                address: data.userAddress,
                bidHash: data.bidHash,
                timestamp: data.timestamp,
                expires: data.expiresAt,
                type: data.verificationType,
                nonce: data.nonce
            };

            const message = JSON.stringify(signingData);

            // Verify signature
            const recoveredAddress = ethers.utils.verifyMessage(message, data.signature);
            const isValidSignature = recoveredAddress.toLowerCase() === data.userAddress.toLowerCase();

            return {
                valid: isValidSignature,
                recoveredAddress,
                expectedAddress: data.userAddress,
                signatureMatch: isValidSignature,
                data: data
            };

        } catch (error) {
            return { valid: false, error: error.message };
        }
    }

    // Get QR code stats
    getQRStats(qrData) {
        try {
            const dataString = typeof qrData === 'string' ? qrData : JSON.stringify(qrData);
            const data = typeof qrData === 'string' ? JSON.parse(qrData) : qrData;

            return {
                dataSize: dataString.length,
                estimatedScanDistance: this.estimateScanDistance(dataString.length),
                compressionRatio: this.calculateCompressionRatio(data),
                securityLevel: this.assessSecurityLevel(data),
                expiryTime: new Date(data.expiresAt),
                timeRemaining: Math.max(0, data.expiresAt - Date.now()),
                qrVersion: this.estimateQRVersion(dataString.length)
            };

        } catch (error) {
            return { error: error.message };
        }
    }

    // Estimate optimal scan distance based on data size
    estimateScanDistance(dataSize) {
        if (dataSize < 100) return 'Very close (5-10cm)';
        if (dataSize < 500) return 'Close (10-20cm)';
        if (dataSize < 1000) return 'Medium (20-30cm)';
        if (dataSize < 1500) return 'Far (30-40cm)';
        return 'Very far (40cm+) - May be difficult to scan';
    }

    // Calculate compression ratio
    calculateCompressionRatio(data) {
        const essentialData = {
            userAddress: data.userAddress,
            bidHash: data.bidHash,
            signature: data.signature
        };
        
        const essentialSize = JSON.stringify(essentialData).length;
        const totalSize = JSON.stringify(data).length;
        
        return Math.round((essentialSize / totalSize) * 100);
    }

    // Assess security level
    assessSecurityLevel(data) {
        let score = 0;
        
        if (data.signature && data.signature.length > 100) score += 30;
        if (data.nonce && data.nonce.length >= 16) score += 20;
        if (data.expiresAt && (data.expiresAt - data.timestamp) <= 3600000) score += 25; // 1 hour
        if (data.chainId) score += 15;
        if (data.metadata) score += 10;
        
        if (score >= 80) return 'High';
        if (score >= 60) return 'Medium';
        return 'Low';
    }

    // Estimate QR version based on data size
    estimateQRVersion(dataSize) {
        if (dataSize <= 25) return 1;
        if (dataSize <= 47) return 2;
        if (dataSize <= 77) return 3;
        if (dataSize <= 114) return 4;
        if (dataSize <= 154) return 5;
        if (dataSize <= 195) return 6;
        if (dataSize <= 224) return 7;
        if (dataSize <= 279) return 8;
        if (dataSize <= 335) return 9;
        return 10; // Maximum for practical mobile scanning
    }

    // Download QR code as file
    downloadQRCode(canvas, filename = 'bid-verification-qr.png') {
        try {
            const link = document.createElement('a');
            link.download = filename;
            link.href = canvas.toDataURL('image/png');
            
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            
            console.log('✅ QR code downloaded:', filename);

        } catch (error) {
            console.error('❌ Download failed:', error);
            throw error;
        }
    }

    // Share QR code via Web Share API
    async shareQRCode(canvas, shareData = {}) {
        if (!navigator.share || !navigator.canShare) {
            throw new Error('Web Share API not supported');
        }

        try {
            canvas.toBlob(async (blob) => {
                const file = new File([blob], 'verification-qr.png', { type: 'image/png' });
                
                const defaultShareData = {
                    title: 'BID Verification QR Code',
                    text: 'Scan this QR code to verify my blockchain identity',
                    files: [file]
                };
                
                const finalShareData = { ...defaultShareData, ...shareData };
                
                if (navigator.canShare(finalShareData)) {
                    await navigator.share(finalShareData);
                    console.log('✅ QR code shared successfully');
                } else {
                    throw new Error('Cannot share this content');
                }
            });

        } catch (error) {
            console.error('❌ Sharing failed:', error);
            throw error;
        }
    }
}

// Export for use in other scripts
if (typeof module !== 'undefined' && module.exports) {
    module.exports = QRGenerator;
} else {
    window.QRGenerator = QRGenerator;
}