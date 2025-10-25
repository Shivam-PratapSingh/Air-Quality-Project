// AirQualityX Utility Functions - Complete Integration
// Place this BEFORE scripts.js in your HTML files

(function() {
  'use strict';

  // ==================== TOAST NOTIFICATION SYSTEM ====================
  const ToastManager = {
    container: null,
    
    init() {
      if (!this.container) {
        this.container = document.createElement('div');
        this.container.className = 'toast-container';
        this.container.style.cssText = 'position: fixed; top: 80px; right: 20px; z-index: 9999;';
        document.body.appendChild(this.container);
      }
    },
    
    show(message, type = 'info', duration = 4000) {
      this.init();
      
      const toast = document.createElement('div');
      toast.className = `toast toast-${type}`;
      
      const icons = {
        success: '✓',
        error: '✕',
        warning: '⚠',
        info: 'ℹ'
      };
      
      const icon = icons[type] || 'ℹ';
      
      toast.innerHTML = `
        <div style="display: flex; align-items: start; gap: 12px;">
          <div style="font-size: 20px; font-weight: bold;">${icon}</div>
          <div style="flex: 1;">
            <div style="font-weight: 600; margin-bottom: 4px;">${this.getTitle(type)}</div>
            <div style="font-size: 0.9em; opacity: 0.9;">${message}</div>
          </div>
          <button onclick="this.parentElement.parentElement.remove()" 
                  style="background: none; border: none; font-size: 20px; cursor: pointer; opacity: 0.6; padding: 0; margin-left: 8px; color: inherit;">
            &times;
          </button>
        </div>
      `;
      
      this.container.appendChild(toast);
      
      if (duration > 0) {
        setTimeout(() => {
          toast.style.animation = 'slideOutRight 0.3s ease';
          setTimeout(() => toast.remove(), 300);
        }, duration);
      }
      
      return toast;
    },
    
    getTitle(type) {
      const titles = {
        success: 'Success',
        error: 'Error',
        warning: 'Warning',
        info: 'Information'
      };
      return titles[type] || 'Notification';
    },
    
    success(message, duration) {
      return this.show(message, 'success', duration);
    },
    
    error(message, duration) {
      return this.show(message, 'error', duration);
    },
    
    warning(message, duration) {
      return this.show(message, 'warning', duration);
    },
    
    info(message, duration) {
      return this.show(message, 'info', duration);
    }
  };

  // ==================== DATA VALIDATION ====================
  const DataValidator = {
    validateCSV(file) {
      const errors = [];
      
      if (file.size > 50 * 1024 * 1024) {
        errors.push('File size exceeds 50MB');
      }
      
      if (!file.name.toLowerCase().endsWith('.csv')) {
        errors.push('File must be a CSV');
      }
      
      return {
        valid: errors.length === 0,
        errors
      };
    },
    
    validateDate(dateStr) {
      const regex = /^\d{4}-\d{2}$/;
      if (!regex.test(dateStr)) {
        return { valid: false, error: 'Date must be in YYYY-MM format' };
      }
      
      const [year, month] = dateStr.split('-').map(Number);
      if (year < 1900 || year > 2100) {
        return { valid: false, error: 'Year must be between 1900 and 2100' };
      }
      
      if (month < 1 || month > 12) {
        return { valid: false, error: 'Month must be between 01 and 12' };
      }
      
      return { valid: true };
    },
    
    validateCity(city) {
      if (!city || city.trim().length === 0) {
        return { valid: false, error: 'City name is required' };
      }
      
      if (city.length > 100) {
        return { valid: false, error: 'City name is too long' };
      }
      
      return { valid: true };
    }
  };

  // ==================== LOADING MANAGER ====================
  const LoadingManager = {
    loaders: new Map(),
    
    show(id, message = 'Loading...') {
      const loader = document.createElement('div');
      loader.id = `loader-${id}`;
      loader.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: rgba(0, 0, 0, 0.5);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 10000;
        backdrop-filter: blur(4px);
        animation: fadeIn 0.2s ease;
      `;
      
      loader.innerHTML = `
        <div style="background: white; padding: 30px; border-radius: 16px; text-align: center; min-width: 300px; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);">
          <div class="spinner-border text-primary mb-3" role="status" style="width: 3rem; height: 3rem;">
            <span class="visually-hidden">Loading...</span>
          </div>
          <div style="font-weight: 600; color: #0b1b2b;">${message}</div>
        </div>
      `;
      
      document.body.appendChild(loader);
      this.loaders.set(id, loader);
    },
    
    hide(id) {
      const loader = this.loaders.get(id);
      if (loader) {
        loader.style.opacity = '0';
        loader.style.transition = 'opacity 0.3s ease';
        setTimeout(() => {
          loader.remove();
          this.loaders.delete(id);
        }, 300);
      }
    },
    
    hideAll() {
      this.loaders.forEach((loader, id) => {
        this.hide(id);
      });
    }
  };

  // ==================== STORAGE MANAGER ====================
  const StorageManager = {
    prefix: 'aqx_',
    
    set(key, value) {
      try {
        localStorage.setItem(this.prefix + key, JSON.stringify(value));
        return true;
      } catch (e) {
        console.error('Storage error:', e);
        return false;
      }
    },
    
    get(key, defaultValue = null) {
      try {
        const item = localStorage.getItem(this.prefix + key);
        return item ? JSON.parse(item) : defaultValue;
      } catch (e) {
        console.error('Storage error:', e);
        return defaultValue;
      }
    },
    
    remove(key) {
      try {
        localStorage.removeItem(this.prefix + key);
        return true;
      } catch (e) {
        console.error('Storage error:', e);
        return false;
      }
    },
    
    clear() {
      try {
        const keys = Object.keys(localStorage);
        keys.forEach(key => {
          if (key.startsWith(this.prefix)) {
            localStorage.removeItem(key);
          }
        });
        return true;
      } catch (e) {
        console.error('Storage error:', e);
        return false;
      }
    }
  };

  // ==================== FORMAT UTILITIES ====================
  const FormatUtils = {
    number(value, decimals = 2) {
      if (value === null || value === undefined || isNaN(value)) return '--';
      return Number(value).toFixed(decimals);
    },
    
    percentage(value, decimals = 1) {
      if (value === null || value === undefined || isNaN(value)) return '--';
      return `${Number(value * 100).toFixed(decimals)}%`;
    },
    
    fileSize(bytes) {
      if (bytes === 0) return '0 Bytes';
      const k = 1024;
      const sizes = ['Bytes', 'KB', 'MB', 'GB'];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
    },
    
    date(dateStr) {
      if (!dateStr) return '--';
      try {
        return new Date(dateStr).toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric'
        });
      } catch (e) {
        return dateStr;
      }
    },
    
    timeAgo(date) {
      const seconds = Math.floor((new Date() - new Date(date)) / 1000);
      
      let interval = seconds / 31536000;
      if (interval > 1) return Math.floor(interval) + ' years ago';
      
      interval = seconds / 2592000;
      if (interval > 1) return Math.floor(interval) + ' months ago';
      
      interval = seconds / 86400;
      if (interval > 1) return Math.floor(interval) + ' days ago';
      
      interval = seconds / 3600;
      if (interval > 1) return Math.floor(interval) + ' hours ago';
      
      interval = seconds / 60;
      if (interval > 1) return Math.floor(interval) + ' minutes ago';
      
      return Math.floor(seconds) + ' seconds ago';
    }
  };

  // ==================== PERFORMANCE UTILITIES ====================
  const PerformanceUtils = {
    debounce(func, wait) {
      let timeout;
      return function executedFunction(...args) {
        const later = () => {
          clearTimeout(timeout);
          func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
      };
    },
    
    throttle(func, limit) {
      let inThrottle;
      return function executedFunction(...args) {
        if (!inThrottle) {
          func(...args);
          inThrottle = true;
          setTimeout(() => inThrottle = false, limit);
        }
      };
    }
  };

  // ==================== CHART UTILITIES ====================
  const ChartUtils = {
    getColorPalette(count = 6) {
      const colors = [
        'rgba(255, 99, 132, 0.8)',
        'rgba(54, 162, 235, 0.8)',
        'rgba(255, 206, 86, 0.8)',
        'rgba(75, 192, 192, 0.8)',
        'rgba(153, 102, 255, 0.8)',
        'rgba(255, 159, 64, 0.8)',
        'rgba(199, 125, 255, 0.8)',
        'rgba(99, 255, 132, 0.8)',
        'rgba(255, 99, 255, 0.8)',
        'rgba(99, 199, 255, 0.8)'
      ];
      return colors.slice(0, count);
    },
    
    exportChartAsImage(chartId, filename = 'chart.png') {
      const canvas = document.getElementById(chartId);
      if (!canvas) {
        ToastManager.error('Chart not found');
        return;
      }
      
      canvas.toBlob((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        ToastManager.success('Chart downloaded successfully');
      });
    }
  };

  // ==================== API HELPER ====================
  const APIHelper = {
    async request(endpoint, options = {}) {
      const API_ROOT = (location.hostname === "localhost" || location.hostname === "127.0.0.1") 
        ? "http://127.0.0.1:5000" 
        : "";
      
      const defaultOptions = {
        headers: {
          'Content-Type': 'application/json'
        }
      };
      
      try {
        const response = await fetch(API_ROOT + endpoint, { ...defaultOptions, ...options });
        const data = await response.json();
        
        if (!response.ok) {
          throw new Error(data.error || 'Request failed');
        }
        
        return { success: true, data };
      } catch (error) {
        console.error('API Error:', error);
        return { success: false, error: error.message };
      }
    },
    
    async get(endpoint) {
      return this.request(endpoint, { method: 'GET' });
    },
    
    async post(endpoint, body) {
      return this.request(endpoint, {
        method: 'POST',
        body: JSON.stringify(body)
      });
    }
  };

  // ==================== CACHE MANAGER ====================
  const CacheManager = {
    cache: new Map(),
    ttl: 5 * 60 * 1000,
    
    set(key, value, ttl = this.ttl) {
      this.cache.set(key, {
        value,
        expiry: Date.now() + ttl
      });
    },
    
    get(key) {
      const item = this.cache.get(key);
      
      if (!item) return null;
      
      if (Date.now() > item.expiry) {
        this.cache.delete(key);
        return null;
      }
      
      return item.value;
    },
    
    has(key) {
      return this.get(key) !== null;
    },
    
    clear() {
      this.cache.clear();
    },
    
    clearExpired() {
      const now = Date.now();
      for (const [key, item] of this.cache.entries()) {
        if (now > item.expiry) {
          this.cache.delete(key);
        }
      }
    }
  };

  // ==================== ANALYTICS TRACKER ====================
  const AnalyticsTracker = {
    events: [],
    
    track(eventName, properties = {}) {
      const event = {
        name: eventName,
        properties,
        timestamp: new Date().toISOString(),
        page: window.location.pathname
      };
      
      this.events.push(event);
      console.log('Analytics Event:', event);
      
      if (this.events.length > 100) {
        this.events.shift();
      }
    },
    
    getEvents() {
      return this.events;
    },
    
    clearEvents() {
      this.events = [];
    }
  };

  // ==================== ERROR HANDLER ====================
  const ErrorHandler = {
    handle(error, context = '') {
      console.error(`Error in ${context}:`, error);
      
      let message = 'An unexpected error occurred';
      
      if (error.message) {
        message = error.message;
      } else if (typeof error === 'string') {
        message = error;
      }
      
      ToastManager.error(message);
      
      AnalyticsTracker.track('error', {
        message,
        context,
        stack: error.stack
      });
    }
  };

  // ==================== CONFIRMATION DIALOG ====================
  const ConfirmDialog = {
    show(message, title = 'Confirm', okText = 'OK', cancelText = 'Cancel') {
      return new Promise((resolve) => {
        const overlay = document.createElement('div');
        overlay.style.cssText = `
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0, 0, 0, 0.5);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 10001;
          backdrop-filter: blur(4px);
          animation: fadeIn 0.2s ease;
        `;
        
        overlay.innerHTML = `
          <div style="background: white; padding: 30px; border-radius: 16px; max-width: 400px; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);">
            <h5 style="margin: 0 0 16px 0; color: #0b1b2b; font-weight: 600;">${title}</h5>
            <p style="margin: 0 0 24px 0; color: #6c757d;">${message}</p>
            <div style="display: flex; gap: 12px; justify-content: flex-end;">
              <button id="dialog-cancel" class="btn btn-outline-secondary">${cancelText}</button>
              <button id="dialog-ok" class="btn btn-primary">${okText}</button>
            </div>
          </div>
        `;
        
        document.body.appendChild(overlay);
        
        document.getElementById('dialog-ok').onclick = () => {
          overlay.remove();
          resolve(true);
        };
        
        document.getElementById('dialog-cancel').onclick = () => {
          overlay.remove();
          resolve(false);
        };
        
        overlay.onclick = (e) => {
          if (e.target === overlay) {
            overlay.remove();
            resolve(false);
          }
        };
      });
    }
  };

  // ==================== KEYBOARD SHORTCUTS ====================
  const KeyboardShortcuts = {
    shortcuts: new Map(),
    
    init() {
      document.addEventListener('keydown', (e) => {
        const key = this.getKeyString(e);
        const handler = this.shortcuts.get(key);
        
        if (handler) {
          e.preventDefault();
          handler(e);
        }
      });
    },
    
    getKeyString(e) {
      const parts = [];
      if (e.ctrlKey) parts.push('ctrl');
      if (e.altKey) parts.push('alt');
      if (e.shiftKey) parts.push('shift');
      parts.push(e.key.toLowerCase());
      return parts.join('+');
    },
    
    register(keyCombo, handler) {
      this.shortcuts.set(keyCombo.toLowerCase(), handler);
    },
    
    unregister(keyCombo) {
      this.shortcuts.delete(keyCombo.toLowerCase());
    }
  };

  // Initialize keyboard shortcuts
  KeyboardShortcuts.init();

  // Register default shortcuts
  KeyboardShortcuts.register('ctrl+/', () => {
    ToastManager.info('Keyboard Shortcuts: Ctrl+K (Search), Ctrl+/ (Help), Ctrl+E (Export)', 5000);
  });

  KeyboardShortcuts.register('ctrl+e', () => {
    const exportBtn = document.getElementById('floating-export-btn');
    if (exportBtn && exportBtn.style.display !== 'none') {
      exportBtn.click();
    }
  });

  // Add animations
  const style = document.createElement('style');
  style.textContent = `
    @keyframes slideOutRight {
      from {
        transform: translateX(0);
        opacity: 1;
      }
      to {
        transform: translateX(400px);
        opacity: 0;
      }
    }
    @keyframes fadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }
  `;
  document.head.appendChild(style);

  // Global error handlers
  window.addEventListener('error', (e) => {
    ErrorHandler.handle(e.error, 'Global');
  });

  window.addEventListener('unhandledrejection', (e) => {
    ErrorHandler.handle(e.reason, 'Promise');
  });

  // Clear expired cache every minute
  setInterval(() => CacheManager.clearExpired(), 60000);

  // ==================== EXPORT ALL UTILITIES ====================
  window.AQXUtils = {
    Toast: ToastManager,
    Validator: DataValidator,
    Loading: LoadingManager,
    Storage: StorageManager,
    Format: FormatUtils,
    Performance: PerformanceUtils,
    Chart: ChartUtils,
    API: APIHelper,
    Keyboard: KeyboardShortcuts,
    Cache: CacheManager,
    Analytics: AnalyticsTracker,
    Error: ErrorHandler,
    Confirm: ConfirmDialog
  };

  console.log('✓ AirQualityX Utilities Loaded');
  console.log('Available via window.AQXUtils');
  console.log('Keyboard Shortcuts: Ctrl+/ (Help), Ctrl+E (Export)');

})();