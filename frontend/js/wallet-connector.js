// js/wallet-connector.js - Multi-wallet connection support
class WalletConnector {
    constructor() {
        this.provider = null;
        this.signer = null;
        this.userAddress = null;
        this.chainId = null;
        this.isConnected = false;
        this.supportedWallets = [
            'MetaMask',
            'WalletConnect',
            'Coinbase Wallet',
            'Trust Wallet'
        ];
    }

    // Initialize wallet connector
    async initialize() {
        console.log('🔗 Initializing wallet connector...');
        
        // Check for previously connected wallet
        if (window.ethereum) {
            try {
                const accounts = await window.ethereum.request({ method: 'eth_accounts' });
                if (accounts.length > 0) {
                    await this.connectMetaMask();
                }
            } catch (error) {
                console.warn('Failed to check existing connection:', error);
            }
        }
        
        // Listen for account changes
        this.setupEventListeners();
    }

    // Setup event listeners for wallet changes
    setupEventListeners() {
        if (window.ethereum) {
            window.ethereum.on('accountsChanged', (accounts) => {
                console.log('👤 Accounts changed:', accounts);
                if (accounts.length === 0) {
                    this.disconnect();
                } else {
                    this.userAddress = accounts[0];
                    this.updateConnectionStatus();
                }
            });

            window.ethereum.on('chainChanged', (chainId) => {
                console.log('🔗 Chain changed:', chainId);
                this.chainId = parseInt(chainId, 16);
                this.checkNetwork();
            });

            window.ethereum.on('disconnect', () => {
                console.log('🔌 Wallet disconnected');
                this.disconnect();
            });
        }
    }

    // Connect to MetaMask
    async connectMetaMask() {
        if (!window.ethereum || !window.ethereum.isMetaMask) {
            throw new Error('MetaMask not found. Please install MetaMask extension.');
        }

        try {
            console.log('🦊 Connecting to MetaMask...');
            
            // Request account access
            const accounts = await window.ethereum.request({ 
                method: 'eth_requestAccounts' 
            });

            if (accounts.length === 0) {
                throw new Error('No accounts found');
            }

            // Initialize ethers provider
            this.provider = new ethers.providers.Web3Provider(window.ethereum);
            this.signer = this.provider.getSigner();
            this.userAddress = accounts[0];
            
            // Get network info
            const network = await this.provider.getNetwork();
            this.chainId = network.chainId;
            
            // Check if we're on the correct network
            await this.checkNetwork();
            
            this.isConnected = true;
            this.updateConnectionStatus();
            
            console.log('✅ MetaMask connected:', this.userAddress);
            return true;

        } catch (error) {
            console.error('❌ MetaMask connection failed:', error);
            throw error;
        }
    }

    // Connect to WalletConnect
    async connectWalletConnect() {
        try {
            console.log('🔗 Connecting to WalletConnect...');
            
            // This would require WalletConnect library
            // For now, show instructions
            throw new Error('WalletConnect integration requires additional setup. Please use MetaMask for now.');
            
        } catch (error) {
            console.error('❌ WalletConnect connection failed:', error);
            throw error;
        }
    }

    // Connect to Coinbase Wallet
    async connectCoinbaseWallet() {
        if (!window.ethereum || !window.ethereum.isCoinbaseWallet) {
            throw new Error('Coinbase Wallet not found. Please install Coinbase Wallet extension.');
        }

        try {
            console.log('💙 Connecting to Coinbase Wallet...');
            
            // Similar to MetaMask connection
            const accounts = await window.ethereum.request({ 
                method: 'eth_requestAccounts' 
            });

            if (accounts.length === 0) {
                throw new Error('No accounts found');
            }

            this.provider = new ethers.providers.Web3Provider(window.ethereum);
            this.signer = this.provider.getSigner();
            this.userAddress = accounts[0];
            
            const network = await this.provider.getNetwork();
            this.chainId = network.chainId;
            
            await this.checkNetwork();
            
            this.isConnected = true;
            this.updateConnectionStatus();
            
            console.log('✅ Coinbase Wallet connected:', this.userAddress);
            return true;

        } catch (error) {
            console.error('❌ Coinbase Wallet connection failed:', error);
            throw error;
        }
    }

    // Auto-detect and connect to available wallet
    async connectWallet() {
        if (!window.ethereum) {
            throw new Error('No Web3 wallet found. Please install MetaMask, Coinbase Wallet, or another Web3 wallet.');
        }

        // Try MetaMask first
        if (window.ethereum.isMetaMask) {
            return await this.connectMetaMask();
        }
        
        // Try Coinbase Wallet
        if (window.ethereum.isCoinbaseWallet) {
            return await this.connectCoinbaseWallet();
        }

        // Generic Web3 provider
        try {
            const accounts = await window.ethereum.request({ 
                method: 'eth_requestAccounts' 
            });

            if (accounts.length === 0) {
                throw new Error('No accounts found');
            }

            this.provider = new ethers.providers.Web3Provider(window.ethereum);
            this.signer = this.provider.getSigner();
            this.userAddress = accounts[0];
            
            const network = await this.provider.getNetwork();
            this.chainId = network.chainId;
            
            await this.checkNetwork();
            
            this.isConnected = true;
            this.updateConnectionStatus();
            
            console.log('✅ Web3 wallet connected:', this.userAddress);
            return true;

        } catch (error) {
            console.error('❌ Wallet connection failed:', error);
            throw error;
        }
    }

    // Check if we're on the correct network
    async checkNetwork() {
        const targetChainId = 80002; // Polygon Amoy testnet
        
        if (this.chainId !== targetChainId) {
            console.warn('⚠️ Wrong network detected. Current:', this.chainId, 'Expected:', targetChainId);
            
            try {
                // Try to switch to the correct network
                await this.switchNetwork(targetChainId);
            } catch (error) {
                console.warn('Failed to switch network:', error);
                // Continue anyway for development
            }
        }
    }

    // Switch to target network
    async switchNetwork(chainId) {
        const chainHex = '0x' + chainId.toString(16);
        
        try {
            await window.ethereum.request({
                method: 'wallet_switchEthereumChain',
                params: [{ chainId: chainHex }]
            });
            
            this.chainId = chainId;
            console.log('✅ Switched to chain:', chainId);
            
        } catch (switchError) {
            // If the network doesn't exist, add it
            if (switchError.code === 4902) {
                await this.addNetwork(chainId);
            } else {
                throw switchError;
            }
        }
    }

    // Add network to wallet
    async addNetwork(chainId) {
        let networkData;
        
        switch (chainId) {
            case 80002: // Polygon Amoy Testnet
                networkData = {
                    chainId: '0x13882',
                    chainName: 'Polygon Amoy Testnet',
                    nativeCurrency: {
                        name: 'MATIC',
                        symbol: 'MATIC',
                        decimals: 18
                    },
                    rpcUrls: ['https://rpc-amoy.polygon.technology'],
                    blockExplorerUrls: ['https://amoy.polygonscan.com/']
                };
                break;
            default:
                throw new Error('Unsupported network');
        }

        try {
            await window.ethereum.request({
                method: 'wallet_addEthereumChain',
                params: [networkData]
            });
            
            this.chainId = chainId;
            console.log('✅ Added and switched to network:', chainId);
            
        } catch (error) {
            console.error('Failed to add network:', error);
            throw error;
        }
    }

    // Disconnect wallet
    disconnect() {
        this.provider = null;
        this.signer = null;
        this.userAddress = null;
        this.chainId = null;
        this.isConnected = false;
        
        this.updateConnectionStatus();
        console.log('👋 Wallet disconnected');
    }

    // Update connection status in UI
    updateConnectionStatus() {
        // This method should be overridden by the implementing page
        console.log('Connection status updated:', {
            connected: this.isConnected,
            address: this.userAddress,
            chainId: this.chainId
        });
    }

    // Get wallet balance
    async getBalance() {
        if (!this.provider || !this.userAddress) {
            throw new Error('Wallet not connected');
        }

        try {
            const balance = await this.provider.getBalance(this.userAddress);
            return ethers.utils.formatEther(balance);
        } catch (error) {
            console.error('Failed to get balance:', error);
            throw error;
        }
    }

    // Sign a message
    async signMessage(message) {
        if (!this.signer) {
            throw new Error('Wallet not connected');
        }

        try {
            const signature = await this.signer.signMessage(message);
            console.log('✅ Message signed');
            return signature;
        } catch (error) {
            console.error('Failed to sign message:', error);
            throw error;
        }
    }

    // Send transaction
    async sendTransaction(transaction) {
        if (!this.signer) {
            throw new Error('Wallet not connected');
        }

        try {
            console.log('📤 Sending transaction...');
            const tx = await this.signer.sendTransaction(transaction);
            console.log('⏳ Transaction sent:', tx.hash);
            
            const receipt = await tx.wait();
            console.log('✅ Transaction confirmed:', receipt.transactionHash);
            
            return receipt;
        } catch (error) {
            console.error('❌ Transaction failed:', error);
            throw error;
        }
    }

    // Get contract instance
    getContract(address, abi) {
        if (!this.signer) {
            throw new Error('Wallet not connected');
        }

        return new ethers.Contract(address, abi, this.signer);
    }

    // Utility: Format address for display
    formatAddress(address, startLength = 6, endLength = 4) {
        if (!address) return '';
        if (address.length <= startLength + endLength) return address;
        
        return `${address.slice(0, startLength)}...${address.slice(-endLength)}`;
    }

    // Utility: Check if address is valid
    isValidAddress(address) {
        try {
            return ethers.utils.isAddress(address);
        } catch {
            return false;
        }
    }

    // Get wallet info
    getWalletInfo() {
        return {
            isConnected: this.isConnected,
            address: this.userAddress,
            formattedAddress: this.formatAddress(this.userAddress),
            chainId: this.chainId,
            provider: this.provider ? 'Connected' : 'Not connected'
        };
    }
}

// Export for use in other scripts
if (typeof module !== 'undefined' && module.exports) {
    module.exports = WalletConnector;
} else {
    window.WalletConnector = WalletConnector;
}