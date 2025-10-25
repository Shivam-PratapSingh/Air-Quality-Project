// Advanced scripts.js with full analytics and forecasting - ERROR FREE
(() => {
  const API_ROOT = (location.hostname === "localhost" || location.hostname === "127.0.0.1") ? "http://127.0.0.1:5000" : "";

  // Set year
  const yEl = document.getElementById('year');
  if (yEl) yEl.textContent = new Date().getFullYear();

  // Dark mode persistence
  const body = document.body;
  const DM_KEY = 'aqx_dark';

  function applyDarkMode(enabled) {
    if (enabled) body.classList.add('dark');
    else body.classList.remove('dark');
    try { localStorage.setItem(DM_KEY, enabled ? '1' : '0'); } catch (e) { }

    // Update all charts
    updateAllChartsTheme(enabled);
  }

  const dm = localStorage.getItem(DM_KEY) === '1';
  applyDarkMode(dm);

  const toggleBtns = document.querySelectorAll('#dark-mode-toggle, #dark-mode-toggle-2');
  toggleBtns.forEach(b => b && b.addEventListener('click', () => applyDarkMode(!body.classList.contains('dark'))));

  function updateAllChartsTheme(isDark) {
    const charts = [window.aqxTimeseriesChart, window.seasonalityChart, window.yearlyTrendChart, window.forecastChart];
    charts.forEach(chart => {
      if (chart) updateChartTheme(chart, isDark);
    });
  }

  function updateChartTheme(chart, isDark) {
    const gridColor = isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)';
    const textColor = isDark ? '#e5e7eb' : '#0b1b2b';

    if (chart.options && chart.options.scales) {
      if (chart.options.scales.x) {
        chart.options.scales.x.grid.color = gridColor;
        chart.options.scales.x.ticks.color = textColor;
      }
      if (chart.options.scales.y) {
        chart.options.scales.y.grid.color = gridColor;
        chart.options.scales.y.ticks.color = textColor;
      }
    }
    if (chart.options && chart.options.plugins && chart.options.plugins.legend) {
      chart.options.plugins.legend.labels.color = textColor;
    }

    chart.update();
  }

  // Month names for display
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // ---- Auth forms ----
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('login-email')?.value || '';
      const password = document.getElementById('login-password')?.value || '';

      try {
        const res = await fetch(API_ROOT + '/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password })
        });
        const jo = await res.json();

        if (jo.ok) {
          localStorage.setItem('aqx_token', jo.token);
          localStorage.setItem('aqx_user', JSON.stringify(jo.user));
          window.location.href = 'dashboard.html';
        } else {
          alert(jo.error || 'Login failed');
        }
      } catch (err) {
        alert('Server error. Is backend running?');
        console.error(err);
      }
    });
  }

  const registerForm = document.getElementById('register-form');
  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(registerForm);
      const payload = {
        fname: fd.get('fname'),
        lname: fd.get('lname'),
        email: fd.get('email'),
        password: fd.get('password')
      };

      if (fd.get('password') !== fd.get('confirm')) {
        alert('Passwords do not match.');
        return;
      }

      try {
        const res = await fetch(API_ROOT + '/api/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const jo = await res.json();

        if (jo.ok) {
          alert('Registered successfully! Redirecting to login.');
          window.location.href = 'login.html';
        } else {
          alert(jo.error || 'Registration failed');
        }
      } catch (err) {
        alert('Server error. Is backend running?');
      }
    });
  }

  // ---- Dashboard sidebar nav ----
  const sidebar = document.getElementById('sidebar');
  const sidebarToggle = document.getElementById('sidebar-toggle');
  if (sidebarToggle) {
    sidebarToggle.addEventListener('click', () => {
      if (sidebar) sidebar.classList.toggle('open');
    });
  }

  const navLinks = document.querySelectorAll('[data-page]');
  navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const page = link.getAttribute('data-page');
      document.querySelectorAll('.page').forEach(p => p.style.display = 'none');
      navLinks.forEach(n => n.classList.remove('active'));
      link.classList.add('active');

      const el = document.querySelector('#page-' + page);
      if (el) el.style.display = '';
      if (sidebar && sidebar.classList.contains('open')) sidebar.classList.remove('open');

      // Load page-specific data
      if (page === 'analytics') loadAnalytics();
      if (page === 'compare') loadCompareCities();
    });
  });

  // ---- Dashboard logout ----
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      localStorage.removeItem('aqx_token');
      localStorage.removeItem('aqx_user');
      window.location.href = 'index.html';
    });
  }

  // ---- Update signed-in user display ----
  const signedUserEl = document.getElementById('signed-user');
  if (signedUserEl) {
    try {
      const user = JSON.parse(localStorage.getItem('aqx_user') || '{}');
      if (user.email) {
        signedUserEl.textContent = user.email;
      }
    } catch (e) {
      console.error('Error parsing user data:', e);
    }
  }

  // ---- Chart globals ----
  let timeseriesChart = null;
  let seasonalityChart = null;
  let yearlyTrendChart = null;
  let forecastChart = null;
  let currentFilters = {
    city: 'all',
    yearRange: null
  };

  // ---- Time series chart with filtering ----
  async function loadTimeseriesChart(cityFilter = 'all', yearRange = null) {
    const tsCanvas = document.getElementById('chart-timeseries');
    if (!tsCanvas || typeof Chart === 'undefined') return;

    const parentWidth = tsCanvas.parentElement.offsetWidth;
    tsCanvas.style.width = '100%';
    tsCanvas.style.height = '350px';
    tsCanvas.width = parentWidth;
    tsCanvas.height = 350;

    try {
      let url = API_ROOT + '/api/timeseries_data';
      const params = new URLSearchParams();
      if (cityFilter && cityFilter !== 'all') {
        params.append('city', cityFilter);
      }
      if (yearRange) {
        params.append('year_range', yearRange);
      }
      if (params.toString()) {
        url += '?' + params.toString();
      }

      const res = await fetch(url);
      const jo = await res.json();

      if (!jo.ok || !jo.timeseries) {
        createDemoChart(tsCanvas);
        return;
      }

      const timeseries = jo.timeseries;
      const isDark = body.classList.contains('dark');

      const datasets = [];
      const colors = [
        'rgba(255, 99, 132, 0.8)',
        'rgba(54, 162, 235, 0.8)',
        'rgba(255, 206, 86, 0.8)',
        'rgba(75, 192, 192, 0.8)',
        'rgba(153, 102, 255, 0.8)',
        'rgba(255, 159, 64, 0.8)'
      ];

      let allLabels = [];
      let colorIndex = 0;

      const sortedCities = Object.keys(timeseries).sort((a, b) => {
        return (timeseries[b].values?.length || 0) - (timeseries[a].values?.length || 0);
      });

      const citiesToShow = (cityFilter && cityFilter !== 'all') ? sortedCities : sortedCities.slice(0, 5);

      citiesToShow.forEach(city => {
        const cityData = timeseries[city];
        if (cityData.labels && cityData.values && cityData.values.length > 0) {
          cityData.labels.forEach(label => {
            if (!allLabels.includes(label)) {
              allLabels.push(label);
            }
          });

          datasets.push({
            label: city,
            data: cityData.values,
            borderColor: colors[colorIndex % colors.length],
            backgroundColor: colors[colorIndex % colors.length].replace('0.8', '0.2'),
            tension: 0.4,
            fill: true,
            pointRadius: 3,
            pointHoverRadius: 5
          });
          colorIndex++;
        }
      });

      allLabels.sort();

      if (timeseriesChart) {
        timeseriesChart.destroy();
      }

      const ctx = tsCanvas.getContext('2d');
      timeseriesChart = new Chart(ctx, {
        type: 'line',
        data: {
          labels: allLabels,
          datasets: datasets
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: {
            mode: 'index',
            intersect: false
          },
          plugins: {
            legend: {
              position: 'top',
              labels: {
                color: isDark ? '#e5e7eb' : '#0b1b2b',
                usePointStyle: true,
                padding: 15
              }
            },
            tooltip: {
              backgroundColor: isDark ? 'rgba(30, 41, 59, 0.95)' : 'rgba(255, 255, 255, 0.95)',
              titleColor: isDark ? '#e5e7eb' : '#0b1b2b',
              bodyColor: isDark ? '#e5e7eb' : '#0b1b2b',
              borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)',
              borderWidth: 1,
              padding: 12,
              displayColors: true,
              callbacks: {
                label: function (context) {
                  let label = context.dataset.label || '';
                  if (label) {
                    label += ': ';
                  }
                  if (context.parsed.y !== null) {
                    label += context.parsed.y.toFixed(2) + ' µg/m³';
                  }
                  return label;
                }
              }
            }
          },
          scales: {
            x: {
              grid: {
                color: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)',
                drawBorder: false
              },
              ticks: {
                color: isDark ? '#e5e7eb' : '#0b1b2b',
                maxRotation: 45,
                minRotation: 0
              }
            },
            y: {
              beginAtZero: false,
              grid: {
                color: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)',
                drawBorder: false
              },
              ticks: {
                color: isDark ? '#e5e7eb' : '#0b1b2b',
                callback: function (value) {
                  return value.toFixed(0) + ' µg/m³';
                }
              }
            }
          }
        }
      });

      window.aqxTimeseriesChart = timeseriesChart;

    } catch (err) {
      console.error('Error loading time series:', err);
      createDemoChart(tsCanvas);
    }
  }

  function createDemoChart(canvas) {
    if (timeseriesChart) {
      timeseriesChart.destroy();
    }

    const isDark = body.classList.contains('dark');
    const ctx = canvas.getContext('2d');
    const labels = ['2020-01', '2020-06', '2021-01', '2021-06', '2022-01', '2022-06', '2023-01', '2023-06', '2024-01'];

    timeseriesChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'New Delhi (PM2.5)',
            data: [120, 110, 130, 115, 100, 95, 105, 98, 92],
            tension: 0.4,
            fill: true,
            borderColor: 'rgba(255, 99, 132, 0.8)',
            backgroundColor: 'rgba(255, 99, 132, 0.2)'
          },
          {
            label: 'Beijing (PM2.5)',
            data: [90, 85, 95, 80, 78, 72, 75, 70, 68],
            tension: 0.4,
            fill: true,
            borderColor: 'rgba(54, 162, 235, 0.8)',
            backgroundColor: 'rgba(54, 162, 235, 0.2)'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            labels: {
              color: isDark ? '#e5e7eb' : '#0b1b2b'
            }
          }
        },
        scales: {
          x: {
            grid: { color: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)' },
            ticks: { color: isDark ? '#e5e7eb' : '#0b1b2b' }
          },
          y: {
            beginAtZero: false,
            grid: { color: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)' },
            ticks: { color: isDark ? '#e5e7eb' : '#0b1b2b' }
          }
        }
      }
    });

    window.aqxTimeseriesChart = timeseriesChart;
  }

  // ---- Analytics loading ----
  async function loadAnalytics() {
    try {
      // Load statistics
      const statsRes = await fetch(API_ROOT + '/api/statistics');
      const statsJ = await statsRes.json();

      if (statsJ.ok && statsJ.statistics && statsJ.statistics.global) {
        const stats = statsJ.statistics.global;
        const statMean = document.getElementById('stat-mean');
        const statMedian = document.getElementById('stat-median');
        const statStd = document.getElementById('stat-std');
        const statMin = document.getElementById('stat-min');
        const statMax = document.getElementById('stat-max');

        if (statMean) statMean.textContent = (stats.mean?.toFixed(2) || '--') + ' µg/m³';
        if (statMedian) statMedian.textContent = (stats.median?.toFixed(2) || '--') + ' µg/m³';
        if (statStd) statStd.textContent = stats.std?.toFixed(2) || '--';
        if (statMin) statMin.textContent = (stats.min?.toFixed(2) || '--') + ' µg/m³';
        if (statMax) statMax.textContent = (stats.max?.toFixed(2) || '--') + ' µg/m³';
      }

      // Load trends
      const trendsRes = await fetch(API_ROOT + '/api/trends');
      const trendsJ = await trendsRes.json();

      if (trendsJ.ok && trendsJ.trends) {
        const trends = trendsJ.trends;

        if (trends.overall) {
          const trendIcon = trends.overall.trend === 'increasing' ? '📈' : '📉';
          const trendClass = trends.overall.trend === 'increasing' ? 'trend-up' : 'trend-down';
          const trendDirection = document.getElementById('trend-direction');
          const trendChange = document.getElementById('trend-change');
          const trendStrength = document.getElementById('trend-strength');

          if (trendDirection) {
            trendDirection.innerHTML = `<span class="${trendClass}">${trendIcon} ${trends.overall.trend}</span>`;
          }
          if (trendChange) {
            trendChange.textContent = `${trends.overall.yearly_change.toFixed(2)} µg/m³/year`;
          }
          if (trendStrength) {
            trendStrength.textContent = `R² = ${trends.overall.r_squared.toFixed(3)}`;
          }

          // Plot yearly trend
          if (trends.overall.yearly_data) {
            plotYearlyTrend(trends.overall.yearly_data);
          }
        }

        if (trends.seasonality) {
          const peakMonth = document.getElementById('peak-month');
          const lowMonth = document.getElementById('low-month');

          if (peakMonth) {
            peakMonth.textContent = monthNames[trends.seasonality.peak_month - 1];
          }
          if (lowMonth) {
            lowMonth.textContent = monthNames[trends.seasonality.low_month - 1];
          }

          // Plot seasonality
          if (trends.seasonality.monthly_avg) {
            plotSeasonality(trends.seasonality.monthly_avg);
          }
        }
      }

    } catch (e) {
      console.error('Error loading analytics:', e);
    }
  }

  function plotSeasonality(monthlyData) {
    const canvas = document.getElementById('chart-seasonality');
    if (!canvas) return;

    const isDark = body.classList.contains('dark');

    if (seasonalityChart) {
      seasonalityChart.destroy();
    }

    // Find the pollutant column
    const pollutantKey = Object.keys(monthlyData[0] || {}).find(k =>
      k.toLowerCase().includes('pm') || k.toLowerCase().includes('no')
    );

    if (!pollutantKey) {
      console.error('No pollutant column found in monthly data');
      return;
    }

    const ctx = canvas.getContext('2d');
    seasonalityChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: monthlyData.map(d => monthNames[d.month - 1]),
        datasets: [{
          label: 'Average PM2.5',
          data: monthlyData.map(d => d[pollutantKey]),
          backgroundColor: 'rgba(54, 162, 235, 0.6)',
          borderColor: 'rgba(54, 162, 235, 1)',
          borderWidth: 1
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: isDark ? 'rgba(30, 41, 59, 0.95)' : 'rgba(255, 255, 255, 0.95)',
            titleColor: isDark ? '#e5e7eb' : '#0b1b2b',
            bodyColor: isDark ? '#e5e7eb' : '#0b1b2b'
          }
        },
        scales: {
          x: {
            grid: { color: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)' },
            ticks: { color: isDark ? '#e5e7eb' : '#0b1b2b' }
          },
          y: {
            beginAtZero: true,
            grid: { color: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)' },
            ticks: { color: isDark ? '#e5e7eb' : '#0b1b2b' }
          }
        }
      }
    });

    window.seasonalityChart = seasonalityChart;
  }

  function plotYearlyTrend(yearlyData) {
    const canvas = document.getElementById('chart-yearly-trend');
    if (!canvas) return;

    const isDark = body.classList.contains('dark');

    if (yearlyTrendChart) {
      yearlyTrendChart.destroy();
    }

    // Find the pollutant column
    const pollutantKey = Object.keys(yearlyData[0] || {}).find(k =>
      k.toLowerCase().includes('pm') || k.toLowerCase().includes('no')
    );

    if (!pollutantKey) {
      console.error('No pollutant column found in yearly data');
      return;
    }

    const ctx = canvas.getContext('2d');
    yearlyTrendChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: yearlyData.map(d => d.year),
        datasets: [{
          label: 'Yearly Average PM2.5',
          data: yearlyData.map(d => d[pollutantKey]),
          borderColor: 'rgba(255, 99, 132, 1)',
          backgroundColor: 'rgba(255, 99, 132, 0.2)',
          tension: 0.3,
          fill: true,
          pointRadius: 5
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: isDark ? 'rgba(30, 41, 59, 0.95)' : 'rgba(255, 255, 255, 0.95)',
            titleColor: isDark ? '#e5e7eb' : '#0b1b2b',
            bodyColor: isDark ? '#e5e7eb' : '#0b1b2b'
          }
        },
        scales: {
          x: {
            grid: { color: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)' },
            ticks: { color: isDark ? '#e5e7eb' : '#0b1b2b' }
          },
          y: {
            beginAtZero: false,
            grid: { color: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)' },
            ticks: { color: isDark ? '#e5e7eb' : '#0b1b2b' }
          }
        }
      }
    });

    window.yearlyTrendChart = yearlyTrendChart;
  }

  // ---- Compare cities ----
  async function loadCompareCities() {
    try {
      const res = await fetch(API_ROOT + '/api/cities');
      const jo = await res.json();

      if (jo.ok && jo.cities) {
        const container = document.getElementById('compare-city-checkboxes');
        if (container) {
          container.innerHTML = jo.cities.slice(0, 10).map(city => `
            <div class="form-check">
              <input class="form-check-input compare-city-checkbox" type="checkbox" value="${city}" id="cmp-${city.replace(/\s+/g, '-')}">
              <label class="form-check-label small" for="cmp-${city.replace(/\s+/g, '-')}">
                ${city}
              </label>
            </div>
          `).join('');
        }
      }
    } catch (e) {
      console.error('Error loading cities for comparison:', e);
    }
  }

  const compareBtn = document.getElementById('compare-btn');
  if (compareBtn) {
    compareBtn.addEventListener('click', async () => {
      const checkboxes = document.querySelectorAll('.compare-city-checkbox:checked');
      const cities = Array.from(checkboxes).map(cb => cb.value);

      if (cities.length < 2) {
        alert('Please select at least 2 cities to compare');
        return;
      }

      try {
        const res = await fetch(API_ROOT + '/api/compare_cities', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cities })
        });
        const jo = await res.json();

        if (jo.ok && jo.comparison) {
          displayComparison(jo.comparison);
        }
      } catch (e) {
        console.error('Error comparing cities:', e);
      }
    });
  }

  function displayComparison(comparison) {
    const container = document.getElementById('comparison-results');
    if (!container) return;

    // Find max value for scaling bars
    const maxVal = Math.max(...Object.values(comparison).map(c => c.mean || 0));

    let html = '<div class="table-responsive"><table class="table table-sm"><thead><tr><th>City</th><th>Mean</th><th>Median</th><th>Max</th><th>Std Dev</th><th>Data Points</th></tr></thead><tbody>';

    for (const [city, data] of Object.entries(comparison)) {
      const barWidth = (data.mean / maxVal * 100).toFixed(1);
      html += `
        <tr>
          <td><strong>${city}</strong></td>
          <td>
            <div class="d-flex align-items-center gap-2">
              <div class="comparison-bar bg-primary" style="width: ${barWidth}%;"></div>
              <small>${data.mean.toFixed(2)}</small>
            </div>
          </td>
          <td>${data.median.toFixed(2)}</td>
          <td>${data.max.toFixed(2)}</td>
          <td>${data.std.toFixed(2)}</td>
          <td><span class="badge bg-secondary">${data.data_points}</span></td>
        </tr>
      `;
    }

    html += '</tbody></table></div>';
    container.innerHTML = html;
  }

  // ---- CSV upload / preview ----
  const uploadBtn = document.getElementById('upload-csv-btn');
  const csvInput = document.getElementById('csv-file');
  const uploadStatus = document.getElementById('upload-status');
  const previewHead = document.getElementById('preview-head');
  const previewBody = document.getElementById('preview-body');
  const previewRowsSelect = document.getElementById('preview-rows');
  const refreshPreviewBtn = document.getElementById('refresh-preview');
  const datasetInfo = document.getElementById('dataset-info');

  async function fetchPreview(rows) {
    if (!rows) rows = 10;

    try {
      const res = await fetch(API_ROOT + '/api/data_preview?rows=' + rows);
      const jo = await res.json();

      if (!jo.ok) {
        if (previewHead) previewHead.innerHTML = '';
        if (previewBody) previewBody.innerHTML = '';
        if (datasetInfo) datasetInfo.textContent = jo.error || '';
        return;
      }

      const data = jo.data || [];
      if (data.length === 0) {
        if (previewHead) previewHead.innerHTML = '';
        if (previewBody) previewBody.innerHTML = '';
        if (datasetInfo) datasetInfo.textContent = 'No data loaded.';
        return;
      }

      if (datasetInfo) datasetInfo.textContent = '';
      const keys = Object.keys(data[0]);
      if (previewHead) {
        previewHead.innerHTML = '<tr>' + keys.map(k => `<th class="text-nowrap">${k}</th>`).join('') + '</tr>';
      }
      if (previewBody) {
        previewBody.innerHTML = data.map(row =>
          '<tr>' + keys.map(k => `<td>${String(row[k]).slice(0, 120)}</td>`).join('') + '</tr>'
        ).join('');
      }
    } catch (err) {
      console.error(err);
      if (previewHead) previewHead.innerHTML = '';
      if (previewBody) previewBody.innerHTML = '';
      if (datasetInfo) datasetInfo.textContent = 'Preview error (server unreachable?)';
    }
  }

  if (refreshPreviewBtn) {
    refreshPreviewBtn.addEventListener('click', () => {
      const r = parseInt(previewRowsSelect?.value || '10');
      fetchPreview(r);
    });
  }

  if (uploadBtn) {
    uploadBtn.addEventListener('click', async () => {
      if (!csvInput || !csvInput.files || csvInput.files.length === 0) {
        alert('Choose a CSV file first.');
        return;
      }

      const file = csvInput.files[0];
      const form = new FormData();
      form.append('file', file);

      if (uploadStatus) {
        uploadStatus.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-2"></i>Uploading and training model...';
      }

      try {
        const res = await fetch(API_ROOT + '/api/upload_csv', { method: 'POST', body: form });
        const jo = await res.json();

        if (!jo.ok) {
          if (uploadStatus) {
            uploadStatus.innerHTML = `<span class="text-danger">${jo.error || 'Upload failed'}</span>`;
          }
          return;
        }

        let statusMsg = `<span class="text-success"><i class="fa-solid fa-check me-1"></i>Uploaded successfully!</span><br>`;
        statusMsg += `<small>${jo.meta.rows} rows · ${jo.meta.cols} columns</small><br>`;

        if (jo.meta.pollutant_col) {
          statusMsg += `<small>Pollutant: ${jo.meta.pollutant_col}</small><br>`;
        }

        if (jo.meta.model_trained) {
          const metrics = jo.meta.model_metrics || {};
          statusMsg += `<small class="text-success">✓ ML Model trained (R²: ${(metrics.r2 || 0).toFixed(3)})</small>`;

          // Update model metrics display
          updateModelMetrics(metrics);
        } else if (jo.meta.model_error) {
          statusMsg += `<small class="text-warning">⚠ Model training: ${jo.meta.model_error}</small>`;
        }

        if (uploadStatus) {
          uploadStatus.innerHTML = statusMsg;
        }

        // Update preview
        const preview = jo.preview || [];
        if (preview.length) {
          const keys = Object.keys(preview[0]);
          if (previewHead) {
            previewHead.innerHTML = '<tr>' + keys.map(k => `<th class="text-nowrap">${k}</th>`).join('') + '</tr>';
          }
          if (previewBody) {
            previewBody.innerHTML = preview.map(row =>
              '<tr>' + keys.map(k => `<td>${String(row[k]).slice(0, 120)}</td>`).join('') + '</tr>'
            ).join('');
          }
        }

        // Reset filters and reload chart
        currentFilters = { city: 'all', yearRange: null };
        await loadTimeseriesChart();

        // Update city dropdowns
        if (jo.meta.cities && jo.meta.cities.length > 0) {
          await updateCityDropdowns(jo.meta.cities);
        }

        // Update top cities
        if (jo.meta.top_cities && jo.meta.top_cities.length > 0) {
          updateTopCitiesList(jo.meta.top_cities);
        }

        // Update KPIs
        updateKPIs(jo.meta);

        // Show export button
        const exportBtn = document.getElementById('floating-export-btn');
        if (exportBtn) exportBtn.style.display = 'block';

      } catch (err) {
        console.error(err);
        if (uploadStatus) {
          uploadStatus.innerHTML = '<span class="text-danger">Upload failed (server unreachable?)</span>';
        }
      }
    });
  }

  function updateKPIs(meta) {
    // Update records count
    const kRec = document.getElementById('kpi-records');
    if (kRec && meta.rows) {
      kRec.textContent = meta.rows.toLocaleString();
    }

    // Update average
    const kAvg = document.getElementById('kpi-avg');
    if (kAvg && meta.statistics && meta.statistics.mean) {
      kAvg.textContent = meta.statistics.mean.toFixed(1);
    }

    // Update trend
    const kTrend = document.getElementById('kpi-trend');
    const kTrendText = document.getElementById('kpi-trend-text');
    if (kTrend && meta.trends && meta.trends.overall) {
      const trend = meta.trends.overall;
      const icon = trend.trend === 'increasing' ? '↑' : '↓';
      const color = trend.trend === 'increasing' ? 'trend-up' : 'trend-down';
      kTrend.innerHTML = `<span class="${color}">${icon} ${Math.abs(trend.yearly_change).toFixed(1)}</span>`;
      if (kTrendText) {
        kTrendText.textContent = `${trend.trend} trend`;
      }
    }

    // Update model accuracy
    const kAcc = document.getElementById('kpi-accuracy');
    if (kAcc && meta.model_metrics && meta.model_metrics.r2) {
      kAcc.textContent = (meta.model_metrics.r2 * 100).toFixed(1) + '%';
    }
  }

  function updateModelMetrics(metrics) {
    const metricsDiv = document.getElementById('model-metrics');
    if (!metricsDiv) return;

    metricsDiv.style.display = 'block';

    const r2Value = document.getElementById('r2-value');
    const r2Progress = document.getElementById('r2-progress');
    const maeValue = document.getElementById('mae-value');
    const rmseValue = document.getElementById('rmse-value');

    if (r2Value && metrics.r2) {
      const r2Percent = (metrics.r2 * 100).toFixed(1);
      r2Value.textContent = r2Percent + '%';
      if (r2Progress) {
        r2Progress.style.width = r2Percent + '%';
      }
    }

    if (maeValue && metrics.mae) {
      maeValue.textContent = metrics.mae.toFixed(2);
    }

    if (rmseValue && metrics.rmse) {
      rmseValue.textContent = metrics.rmse.toFixed(2);
    }
  }

  async function updateCityDropdowns(cities) {
    const predictCitySelect = document.getElementById('predict-city');
    const cityFilterSelect = document.getElementById('city-select');
    const forecastCitySelect = document.getElementById('forecast-city');

    const cityOptions = cities.map(city => `<option value="${city}">${city}</option>`).join('');

    if (predictCitySelect) {
      predictCitySelect.innerHTML = cityOptions;
    }

    if (forecastCitySelect) {
      forecastCitySelect.innerHTML = cityOptions;
    }

    if (cityFilterSelect) {
      cityFilterSelect.innerHTML = '<option value="all">All cities (top 5)</option>' + cityOptions;
    }
  }

  function updateTopCitiesList(topCities) {
    const topCitiesList = document.getElementById('top-cities');
    if (!topCitiesList) return;

    topCitiesList.innerHTML = topCities.map((item, idx) =>
      `<li><span class="badge bg-primary me-2">${idx + 1}</span>${item.city} – <strong>${item.value}</strong> µg/m³</li>`
    ).join('');
  }

  // ---- Prediction form ----
  const predictForm = document.getElementById('predict-form');
  if (predictForm) {
    predictForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();

      const citySelect = document.getElementById('predict-city');
      const dateInput = document.getElementById('predict-date');

      const city = citySelect ? citySelect.value : '';
      const date = dateInput ? dateInput.value : '';

      if (!city || !date) {
        alert('Provide city and date (YYYY-MM).');
        return;
      }

      const outputDiv = document.getElementById('prediction-output');
      const predValue = document.getElementById('pred-value');

      if (outputDiv) outputDiv.style.display = '';
      if (predValue) predValue.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Predicting...';

      try {
        const res = await fetch(API_ROOT + '/api/predict', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ city, date })
        });
        const jo = await res.json();

        if (!jo.ok) {
          alert(jo.error || 'Prediction error');
          if (outputDiv) outputDiv.style.display = 'none';
          return;
        }

        const predCityName = document.getElementById('pred-city-name');
        const predDate = document.getElementById('pred-date');
        const predConfidence = document.getElementById('pred-confidence');
        const predInterval = document.getElementById('pred-interval');

        if (predCityName) predCityName.textContent = city;
        if (predDate) predDate.textContent = date;
        if (predValue) predValue.textContent = `${jo.prediction} ${jo.units || 'µg/m³'}`;
        if (predConfidence) predConfidence.textContent = jo.confidence || '';

        // Update prediction interval
        if (predInterval && jo.lower_bound !== undefined && jo.upper_bound !== undefined) {
          predInterval.textContent = `95% CI: [${jo.lower_bound}, ${jo.upper_bound}] µg/m³`;
        }

        // Add model type badge
        if (jo.model_type && predValue) {
          const badge = jo.model_type.includes('ML') ?
            '<span class="badge bg-success ms-2">ML Model</span>' :
            '<span class="badge bg-info ms-2">Aggregate</span>';
          predValue.innerHTML += badge;
        }

      } catch (err) {
        console.error(err);
        alert('Prediction request failed (server unreachable?)');
        if (outputDiv) outputDiv.style.display = 'none';
      }
    });
  }

  // ---- Batch forecast ----
  const forecastBtn = document.getElementById('forecast-btn');
  if (forecastBtn) {
    forecastBtn.addEventListener('click', async () => {
      const forecastCitySelect = document.getElementById('forecast-city');
      const forecastMonthsInput = document.getElementById('forecast-months');

      const city = forecastCitySelect ? forecastCitySelect.value : '';
      const months = forecastMonthsInput ? parseInt(forecastMonthsInput.value) : 6;

      if (!city) {
        alert('Please select a city');
        return;
      }

      forecastBtn.disabled = true;
      forecastBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-2"></i>Generating...';

      try {
        const res = await fetch(API_ROOT + '/api/predict_batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ city, months })
        });
        const jo = await res.json();

        if (!jo.ok) {
          alert(jo.error || 'Forecast failed');
          return;
        }

        // Display forecast chart
        displayForecastChart(jo.predictions, city);

        // Display forecast table
        displayForecastTable(jo.predictions);

        // Show export button
        const exportForecastBtn = document.getElementById('export-forecast-btn');
        if (exportForecastBtn) {
          exportForecastBtn.style.display = 'block';
          exportForecastBtn.onclick = () => exportForecast(jo.predictions, city);
        }

      } catch (e) {
        console.error('Forecast error:', e);
        alert('Failed to generate forecast');
      } finally {
        forecastBtn.disabled = false;
        forecastBtn.innerHTML = '<i class="fa-solid fa-rocket me-2"></i>Generate Forecast';
      }
    });
  }

  function displayForecastChart(predictions, city) {
    const canvas = document.getElementById('chart-forecast');
    if (!canvas) return;

    const isDark = body.classList.contains('dark');

    if (forecastChart) {
      forecastChart.destroy();
    }

    const ctx = canvas.getContext('2d');
    forecastChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: predictions.map(p => p.date),
        datasets: [{
          label: `${city} - Forecast`,
          data: predictions.map(p => p.value),
          borderColor: 'rgba(75, 192, 192, 1)',
          backgroundColor: 'rgba(75, 192, 192, 0.2)',
          tension: 0.4,
          fill: true,
          pointRadius: 5,
          pointHoverRadius: 7
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
          legend: {
            display: true,
            labels: {
              color: isDark ? '#e5e7eb' : '#0b1b2b'
            }
          },
          tooltip: {
            backgroundColor: isDark ? 'rgba(30, 41, 59, 0.95)' : 'rgba(255, 255, 255, 0.95)',
            titleColor: isDark ? '#e5e7eb' : '#0b1b2b',
            bodyColor: isDark ? '#e5e7eb' : '#0b1b2b',
            callbacks: {
              label: function (context) {
                return `Predicted: ${context.parsed.y.toFixed(2)} µg/m³`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { color: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)' },
            ticks: {
              color: isDark ? '#e5e7eb' : '#0b1b2b',
              maxRotation: 45
            }
          },
          y: {
            beginAtZero: false,
            grid: { color: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)' },
            ticks: {
              color: isDark ? '#e5e7eb' : '#0b1b2b',
              callback: function (value) {
                return value.toFixed(0) + ' µg/m³';
              }
            }
          }
        }
      }
    });

    window.forecastChart = forecastChart;
  }

  function displayForecastTable(predictions) {
    const container = document.getElementById('forecast-table-container');
    const tbody = document.getElementById('forecast-table-body');

    if (!container || !tbody) return;

    container.style.display = 'block';

    tbody.innerHTML = predictions.map(p => {
      const status = p.value > 100 ? '<span class="badge bg-danger">High</span>' :
        p.value > 50 ? '<span class="badge bg-warning">Moderate</span>' :
          '<span class="badge bg-success">Good</span>';

      return `
        <tr>
          <td>${p.date}</td>
          <td><strong>${p.value.toFixed(2)}</strong> µg/m³</td>
          <td>${status}</td>
        </tr>
      `;
    }).join('');
  }

  function exportForecast(predictions, city) {
    const csv = 'Date,Predicted Value (µg/m³)\n' +
      predictions.map(p => `${p.date},${p.value}`).join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `forecast_${city}_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  }

  // ---- Filter functionality ----
  const applyFiltersBtn = document.getElementById('apply-filters');
  const resetFiltersBtn = document.getElementById('reset-filters');

  if (applyFiltersBtn) {
    applyFiltersBtn.addEventListener('click', async () => {
      const citySelect = document.getElementById('city-select');
      const dateRangeInput = document.getElementById('date-range');

      const cityFilter = citySelect ? citySelect.value : 'all';
      const dateRangeValue = dateRangeInput ? dateRangeInput.value : '';

      let yearRange = null;
      if (dateRangeValue) {
        yearRange = dateRangeValue.trim();
      }

      currentFilters.city = cityFilter;
      currentFilters.yearRange = yearRange;

      const chartContainer = document.getElementById('chart-timeseries')?.parentElement;
      const filterStatus = document.getElementById('filter-status');

      if (chartContainer) {
        chartContainer.style.opacity = '0.5';
      }

      if (filterStatus) {
        filterStatus.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i>Updating...';
      }

      await loadTimeseriesChart(cityFilter, yearRange);

      if (chartContainer) {
        chartContainer.style.opacity = '1';
      }

      if (filterStatus) {
        const filterText = [];
        if (cityFilter !== 'all') filterText.push(cityFilter);
        if (yearRange) filterText.push(yearRange);

        if (filterText.length > 0) {
          filterStatus.innerHTML = `<i class="fa-solid fa-filter me-1"></i>Filtered: ${filterText.join(', ')}`;
        } else {
          filterStatus.innerHTML = '';
        }
      }
    });
  }

  if (resetFiltersBtn) {
    resetFiltersBtn.addEventListener('click', async () => {
      const citySelect = document.getElementById('city-select');
      const dateRangeInput = document.getElementById('date-range');

      if (citySelect) citySelect.value = 'all';
      if (dateRangeInput) dateRangeInput.value = '';

      currentFilters = { city: 'all', yearRange: null };

      const chartContainer = document.getElementById('chart-timeseries')?.parentElement;
      const filterStatus = document.getElementById('filter-status');

      if (chartContainer) {
        chartContainer.style.opacity = '0.5';
      }

      if (filterStatus) {
        filterStatus.innerHTML = '<i class="fa-solid fa-spinner fa-spin me-1"></i>Resetting...';
      }

      await loadTimeseriesChart();

      if (chartContainer) {
        chartContainer.style.opacity = '1';
      }

      if (filterStatus) {
        filterStatus.innerHTML = '';
      }
    });
  }

  // ---- Export data functionality ----
  const floatingExportBtn = document.getElementById('floating-export-btn');
  if (floatingExportBtn) {
    floatingExportBtn.addEventListener('click', async () => {
      const cityFilter = currentFilters.city || 'all';
      const yearRange = currentFilters.yearRange || null;

      try {
        const res = await fetch(API_ROOT + '/api/export_data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ city: cityFilter, year_range: yearRange })
        });
        const jo = await res.json();

        if (jo.ok && jo.download_url) {
          window.location.href = API_ROOT + jo.download_url;
        } else {
          alert('Export failed');
        }
      } catch (e) {
        console.error('Export error:', e);
        alert('Failed to export data');
      }
    });
  }

  // ---- Initialize on dashboard load ----
  if (document.querySelector('#page-overview')) {
    loadTimeseriesChart();

    (async () => {
      try {
        const metaRes = await fetch(API_ROOT + '/api/dataset_meta');
        const metaJ = await metaRes.json();
        if (metaJ.ok && metaJ.meta) {
          updateKPIs(metaJ.meta);

          if (metaJ.meta.top_cities) {
            updateTopCitiesList(metaJ.meta.top_cities);
          }
        }

        const citiesRes = await fetch(API_ROOT + '/api/cities');
        const citiesJ = await citiesRes.json();
        if (citiesJ.ok && citiesJ.cities) {
          await updateCityDropdowns(citiesJ.cities);
        }
      } catch (e) {
        console.log('No dataset loaded yet');
      }
    })();
  }

  // ---- Initialize on explorer page ----
  if (document.querySelector('#page-explorer')) {
    (async () => {
      try {
        const rows = previewRowsSelect ? parseInt(previewRowsSelect.value) : 10;
        await fetchPreview(rows);
        const metaRes = await fetch(API_ROOT + '/api/dataset_meta');
        const metaJ = await metaRes.json();
        if (metaJ.ok && metaJ.meta) {
          if (datasetInfo) {
            datasetInfo.textContent = `${metaJ.meta.filename} · ${metaJ.meta.rows} rows`;
          }
        }
      } catch (e) {
        console.log('Error loading explorer data:', e);
      }
    })();
  }

})();