const { app, BrowserWindow, shell, Menu, dialog } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');

let mainWindow;
let apiProcess;
let webServerProcess;
let apiReady = false;
let webReady = false;

const isDev = !app.isPackaged;
const WEB_PORT = 3000;
const API_PORT = 3001;
const MAX_STARTUP_WAIT = 30000; // 30 seconds

function getResourcesPath() {
  return isDev
    ? path.join(__dirname, '../../..')
    : path.join(process.resourcesPath, 'resources');
}

function getUserDataPath() {
  return app.getPath('userData');
}

function createMenu() {
  const template = [
    {
      label: 'AUTHORITY',
      submenu: [
        { label: 'Tableau de bord', accelerator: 'CmdOrCtrl+1', click: () => loadApp('web') },
        { label: 'Portal Client', accelerator: 'CmdOrCtrl+2', click: () => loadApp('portal') },
        { label: 'Authority X', accelerator: 'CmdOrCtrl+3', click: () => loadApp('x') },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'Édition',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' }
      ]
    },
    {
      label: 'Affichage',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Fenêtre',
      submenu: [
        { role: 'minimize' },
        { role: 'close' }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function createWindow() {
  try {
    mainWindow = new BrowserWindow({
      width: 1440,
      height: 900,
      minWidth: 1024,
      minHeight: 768,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        nodeIntegration: false,
        contextIsolation: true,
      },
      title: 'AUTHORITY ERP',
      icon: path.join(__dirname, '../build/icon.png'),
      show: false,
    });

    // Loading screen
    mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(getLoadingHtml())}`);

    mainWindow.on('ready-to-show', () => {
      mainWindow.show();
    });

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('http')) {
        shell.openExternal(url);
      }
      return { action: 'deny' };
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
    });

    mainWindow.webContents.on('crashed', () => {
      console.error('Window crashed');
      showError('La fenêtre a planté. Veuillez redémarrer l\'application.');
    });

    mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
      console.error('Failed to load:', errorCode, errorDescription);
      if (!isDev) {
        showError(`Erreur de chargement: ${errorDescription}\n\nVérifiez que les serveurs sont démarrés.`);
      }
    });

    return mainWindow;
  } catch (error) {
    console.error('Error creating window:', error);
    return null;
  }
}

function getLoadingHtml() {
  const logoPath = path.join(__dirname, '../build/company-logo.png');
  const logoBase64 = fs.existsSync(logoPath)
    ? fs.readFileSync(logoPath).toString('base64')
    : '';

  return `
    <!DOCTYPE html>
    <html lang="fr">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>AUTHORITY ERP</title>
      <style>
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }

        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Helvetica Neue', Arial, sans-serif;
          background: #0f172a;
          color: #e2e8f0;
          display: flex;
          justify-content: center;
          align-items: center;
          height: 100vh;
          overflow: hidden;
        }

        .container {
          text-align: center;
          max-width: 480px;
          padding: 40px;
        }

        .logo {
          width: 180px;
          height: auto;
          margin-bottom: 32px;
          filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.3));
        }

        .tagline {
          font-size: 14px;
          color: #64748b;
          margin-bottom: 48px;
          letter-spacing: 0.5px;
        }

        .status-container {
          background: rgba(30, 41, 59, 0.6);
          border: 1px solid rgba(148, 163, 184, 0.1);
          border-radius: 12px;
          padding: 24px;
          margin-bottom: 24px;
          backdrop-filter: blur(10px);
        }

        .status-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 0;
          border-bottom: 1px solid rgba(148, 163, 184, 0.1);
        }

        .status-item:last-child {
          border-bottom: none;
        }

        .status-label {
          font-size: 14px;
          color: #94a3b8;
          font-weight: 500;
        }

        .status-value {
          font-size: 13px;
          color: #64748b;
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .status-value.ready {
          color: #10b981;
        }

        .status-value.error {
          color: #ef4444;
        }

        .spinner {
          width: 16px;
          height: 16px;
          border: 2px solid rgba(100, 116, 139, 0.3);
          border-top-color: #3b82f6;
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
        }

        .check {
          width: 16px;
          height: 16px;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .check::after {
          content: '✓';
          font-size: 14px;
          font-weight: bold;
        }

        .error-icon {
          width: 16px;
          height: 16px;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .error-icon::after {
          content: '✕';
          font-size: 14px;
          font-weight: bold;
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        .progress-bar {
          width: 100%;
          height: 3px;
          background: rgba(30, 41, 59, 0.8);
          border-radius: 2px;
          overflow: hidden;
          margin-top: 16px;
        }

        .progress-fill {
          height: 100%;
          background: linear-gradient(90deg, #3b82f6 0%, #8b5cf6 100%);
          width: 0%;
          transition: width 0.3s ease;
          animation: progress 2s ease-in-out infinite;
        }

        @keyframes progress {
          0% { width: 0%; margin-left: 0%; }
          50% { width: 50%; margin-left: 25%; }
          100% { width: 0%; margin-left: 100%; }
        }

        .error-message {
          background: rgba(239, 68, 68, 0.1);
          border: 1px solid rgba(239, 68, 68, 0.3);
          border-radius: 8px;
          padding: 16px;
          margin-top: 16px;
          font-size: 13px;
          color: #fca5a5;
          line-height: 1.5;
          display: none;
        }

        .error-message.visible {
          display: block;
        }

        .footer {
          margin-top: 32px;
          font-size: 12px;
          color: #475569;
        }
      </style>
    </head>
    <body>
      <div class="container">
        ${logoBase64 ? `<img src="data:image/png;base64,${logoBase64}" alt="AUTHORITY" class="logo">` : '<h1 style="font-size: 32px; margin-bottom: 32px;">AUTHORITY</h1>'}
        <div class="tagline">Powered by AUTHORITY® · Haithem Hammami</div>

        <div class="status-container">
          <div class="status-item">
            <span class="status-label">API Backend</span>
            <span class="status-value" id="api-status">
              <div class="spinner"></div>
              <span>Démarrage...</span>
            </span>
          </div>
          <div class="status-item">
            <span class="status-label">Application Web</span>
            <span class="status-value" id="web-status">
              <div class="spinner"></div>
              <span>Démarrage...</span>
            </span>
          </div>
          <div class="progress-bar">
            <div class="progress-fill"></div>
          </div>
        </div>

        <div class="error-message" id="error-message"></div>

        <div class="footer">
          © 2026 AUTHORITY ERP. Tous droits réservés.
        </div>
      </div>

      <script>
        window.updateStatus = function(apiOk, webOk, error) {
          const apiStatus = document.getElementById('api-status');
          const webStatus = document.getElementById('web-status');
          const errorMsg = document.getElementById('error-message');

          if (apiOk === true) {
            apiStatus.className = 'status-value ready';
            apiStatus.innerHTML = '<div class="check"></div><span>Prête</span>';
          } else if (apiOk === false) {
            apiStatus.className = 'status-value error';
            apiStatus.innerHTML = '<div class="error-icon"></div><span>Erreur</span>';
          }

          if (webOk === true) {
            webStatus.className = 'status-value ready';
            webStatus.innerHTML = '<div class="check"></div><span>Prêt</span>';
          } else if (webOk === false) {
            webStatus.className = 'status-value error';
            webStatus.innerHTML = '<div class="error-icon"></div><span>Erreur</span>';
          }

          if (error) {
            errorMsg.textContent = error;
            errorMsg.classList.add('visible');
            document.querySelector('.progress-bar').style.display = 'none';
          }
        };
      </script>
    </body>
    </html>
  `;
}

function showError(message) {
  updateStatus(null, null, message);
}

function updateStatus(apiOk, webOk, error) {
  if (mainWindow) {
    mainWindow.webContents.executeJavaScript(`
      updateStatus(${apiOk}, ${webOk}, ${error ? `'${error.replace(/'/g, "\\'")}'` : 'null'});
    `);
  }
}

function checkServer(port, timeout = 5000) {
  return new Promise((resolve) => {
    const req = http.get(`http://localhost:${port}`, (res) => {
      resolve(res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(timeout, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForServers() {
  const startTime = Date.now();

  while (Date.now() - startTime < MAX_STARTUP_WAIT) {
    apiReady = await checkServer(API_PORT);
    webReady = await checkServer(WEB_PORT);

    updateStatus(apiReady, webReady);

    if (apiReady && webReady) {
      return true;
    }

    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  return false;
}

function loadApp(appName) {
  let url;
  if (isDev) {
    switch (appName) {
      case 'web':
        url = `http://localhost:${WEB_PORT}`;
        break;
      case 'portal':
        url = `http://localhost:${PORTAL_PORT}`;
        break;
      case 'x':
        url = `http://localhost:5173`;
        break;
      default:
        url = `http://localhost:${WEB_PORT}`;
    }
  } else {
    const resourcesPath = getResourcesPath();
    switch (appName) {
      case 'web':
        url = `http://localhost:${WEB_PORT}`;
        break;
      case 'portal':
        url = `file://${path.join(resourcesPath, 'portal', 'index.html')}`;
        break;
      case 'x':
        url = `file://${path.join(resourcesPath, 'x', 'index.html')}`;
        break;
      default:
        url = `http://localhost:${WEB_PORT}`;
    }
  }

  if (mainWindow) {
    mainWindow.loadURL(url);
    mainWindow.setTitle(`AUTHORITY — ${appName.charAt(0).toUpperCase() + appName.slice(1)}`);
  }
}

function startApi() {
  const resourcesPath = getResourcesPath();
  const apiPath = path.join(resourcesPath, 'api');
  const envPath = path.join(getUserDataPath(), '.env');

  if (!fs.existsSync(apiPath)) {
    console.error('API not found at:', apiPath);
    showError('API non trouvée. Réinstallez l\'application.');
    return;
  }

  // Load .env from user data
  let envVars = { ...process.env };
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf8');
    envContent.split('\n').forEach(line => {
      const [key, ...valueParts] = line.split('=');
      if (key && valueParts.length > 0) {
        envVars[key.trim()] = valueParts.join('=').trim();
      }
    });
  }

  console.log('Starting API from:', apiPath);

  apiProcess = spawn('node', ['main.js'], {
    cwd: apiPath,
    env: {
      ...envVars,
      PORT: API_PORT,
      NODE_ENV: 'production',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  apiProcess.stdout.on('data', (data) => {
    console.log(`[API] ${data}`);
  });

  apiProcess.stderr.on('data', (data) => {
    console.error(`[API ERROR] ${data}`);
  });

  apiProcess.on('close', (code) => {
    console.log(`[API] Process exited with code ${code}`);
    if (code !== 0) {
      showError(`API arrêtée (code ${code}). Vérifiez la configuration PostgreSQL dans .env`);
    }
  });

  apiProcess.on('error', (error) => {
    console.error('[API] Failed to start:', error);
    showError(`Impossible de démarrer l'API: ${error.message}`);
  });
}

function startWebServer() {
  if (isDev) {
    console.log('Dev mode: Web server should be started manually');
    return;
  }

  const resourcesPath = getResourcesPath();
  const webPath = path.join(resourcesPath, 'web');

  if (!fs.existsSync(webPath)) {
    console.error('Web app not found at:', webPath);
    showError('Application web non trouvée. Réinstallez l\'application.');
    return;
  }

  console.log('Starting Web server from:', webPath);

  webServerProcess = spawn('node', ['server.js'], {
    cwd: webPath,
    env: {
      ...process.env,
      PORT: WEB_PORT,
      NODE_ENV: 'production',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  webServerProcess.stdout.on('data', (data) => {
    console.log(`[WEB] ${data}`);
  });

  webServerProcess.stderr.on('data', (data) => {
    console.error(`[WEB ERROR] ${data}`);
  });

  webServerProcess.on('close', (code) => {
    console.log(`[WEB] Process exited with code ${code}`);
    if (code !== 0) {
      showError(`Serveur web arrêté (code ${code})`);
    }
  });

  webServerProcess.on('error', (error) => {
    console.error('[WEB] Failed to start:', error);
    showError(`Impossible de démarrer le serveur web: ${error.message}`);
  });
}

function stopProcesses() {
  if (apiProcess) {
    apiProcess.kill();
    apiProcess = null;
  }
  if (webServerProcess) {
    webServerProcess.kill();
    webServerProcess = null;
  }
}

function createDefaultEnv() {
  const envPath = path.join(getUserDataPath(), '.env');
  if (!fs.existsSync(envPath)) {
    const defaultEnv = `# AUTHORITY ERP Configuration
# PostgreSQL (configuration par défaut)
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/authority

# Redis (optionnel)
# REDIS_URL=redis://localhost:6379

# Application
NODE_ENV=production
PORT=${API_PORT}
WEB_PORT=${WEB_PORT}
`;
    fs.writeFileSync(envPath, defaultEnv);
    console.log('Created default .env at:', envPath);
  }
}

app.whenReady().then(async () => {
  console.log('Electron app is ready');
  createMenu();

  if (!isDev) {
    createDefaultEnv();
    createWindow();
    startApi();
    startWebServer();

    // Wait for servers to be ready
    const ready = await waitForServers();

    if (ready) {
      loadApp('web');
    } else {
      showError('Timeout: Les serveurs n\'ont pas démarré. Vérifiez la configuration PostgreSQL.');
    }
  } else {
    createWindow();
    loadApp('web');
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
      if (!isDev) {
        loadApp('web');
      } else {
        loadApp('web');
      }
    }
  });
});

app.on('window-all-closed', () => {
  console.log('All windows closed');
  stopProcesses();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  console.log('Before quit');
  stopProcesses();
});

app.on('quit', () => {
  console.log('App quit');
  stopProcesses();
});

app.on('error', (error) => {
  console.error('App error:', error);
});
