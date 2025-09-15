// js/camera-scanner.js
class CameraScanner {
    constructor(videoElementId, onResultCallback, onErrorCallback) {
        this.video = document.getElementById(videoElementId);
        this.onResult = onResultCallback;
        this.onError = onErrorCallback;
        this.qrScanner = null;
    }

    async init() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            this.onError && this.onError(new Error('Camera API not supported'));
            return;
        }

        try {
            // Request camera access with environment facing mode (back camera if available)
            this.stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'environment' }
            });
            this.video.srcObject = this.stream;
            await this.video.play();

            // Initialize QR Scanner library (from qr-scanner.umd.min.js)
            this.qrScanner = new QrScanner(
                this.video,
                result => {
                    this.onResult && this.onResult(result);
                },
                {
                    highlightScanRegion: true,
                    highlightCodeOutline: true,
                }
            );

            await this.qrScanner.start();
        } catch (error) {
            this.onError && this.onError(error);
        }
    }

    async start() {
        if (this.qrScanner) {
            await this.qrScanner.start();
        }
    }

    async stop() {
        if (this.qrScanner) {
            await this.qrScanner.stop();
        }
        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
            this.video.srcObject = null;
        }
    }
}

// Export or assign to window for browser
if (typeof module !== 'undefined' && module.exports) {
    module.exports = CameraScanner;
} else {
    window.CameraScanner = CameraScanner;
}
