const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');
const net = require('net');

const PORT = 40592;
let mainWindow = null;
let isScanningSerialPorts = false;
let scannedSerialPorts = [];
let preferredSerialPortName = '';

// Create a tiny local server to serve the React Native files
const server = http.createServer((req, res) => {
  const webBuildDir = path.join(__dirname, 'web-build');
  let rawPath = '/';
  try {
    rawPath = decodeURIComponent((req.url || '/').split('?')[0]);
  } catch {
    rawPath = '/';
  }
  const safeRelPath = path.normalize(rawPath).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');
  let filePath = path.join(webBuildDir, safeRelPath);

  const existsAsFile =
    safeRelPath !== '' &&
    filePath.startsWith(webBuildDir) &&
    fs.existsSync(filePath) &&
    fs.statSync(filePath).isFile();

  if (!existsAsFile) {
    if (path.extname(safeRelPath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
    filePath = path.join(webBuildDir, 'index.html');
  }

  const extname = String(path.extname(filePath)).toLowerCase();
  const mimeTypes = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.ttf': 'font/ttf',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.otf': 'font/otf',
    '.eot': 'application/vnd.ms-fontobject'
  };

  const contentType = mimeTypes[extname] || 'application/octet-stream';

  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(500);
      res.end('Server error: ' + error.code);
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content);
    }
  });
});

ipcMain.handle('printer:list', async () => {
  if (!mainWindow || mainWindow.isDestroyed()) return [];
  return mainWindow.webContents.getPrintersAsync();
});

ipcMain.handle('printer:print-html', async (_event, { html, deviceName }) => {
  const printWin = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
    },
  });

  try {
    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    await new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('Printer did not respond in time (print timed out)'));
      }, 20000);

      printWin.webContents.print(
        {
          silent: true,
          printBackground: true,
          deviceName: deviceName || undefined,
          margins: { marginType: 'none' },
        },
        (success, failureReason) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (success) resolve();
          else reject(new Error(failureReason || 'Print failed'));
        }
      );
    });
    return { printed: true };
  } finally {
    if (!printWin.isDestroyed()) printWin.close();
  }
});

ipcMain.handle('printer:print-network', async (_event, { host, port = 9100, dataBase64 }) => {
  const buffer = Buffer.from(dataBase64, 'base64');
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (err) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve({ printed: true });
    };

    socket.setTimeout(5000);
    socket.connect(port, host, () => {
      socket.write(buffer, (writeErr) => {
        if (writeErr) {
          finish(writeErr);
          return;
        }
        socket.end(() => finish());
      });
    });
    socket.on('timeout', () => finish(new Error(`Printer connection timed out at ${host}:${port}`)));
    socket.on('error', (err) => finish(err));
  });
});

ipcMain.handle('printer:begin-serial-scan', () => {
  isScanningSerialPorts = true;
  scannedSerialPorts = [];
  return true;
});

ipcMain.handle('printer:finish-serial-scan', () => {
  isScanningSerialPorts = false;
  return scannedSerialPorts;
});

ipcMain.handle('printer:set-preferred-serial-port', (_event, portName) => {
  preferredSerialPortName = String(portName || '');
  return preferredSerialPortName;
});

function setupSerialPermissions() {
  const ses = session.defaultSession;
  ses.setPermissionCheckHandler((_webContents, permission) => {
    if (permission === 'serial') return true;
    return true;
  });
  ses.setDevicePermissionHandler((details) => {
    if (details.deviceType === 'serial') return true;
    return false;
  });
  ses.on('select-serial-port', (event, portList, _webContents, callback) => {
    event.preventDefault();
    const mapped = (portList || []).map((p) => ({
      portId: p.portId,
      portName: p.portName || '',
      displayName: p.displayName || '',
      deviceInstanceId: p.deviceInstanceId || '',
    }));

    if (isScanningSerialPorts) {
      scannedSerialPorts = mapped;
      isScanningSerialPorts = false;
      callback('');
      return;
    }

    if (preferredSerialPortName) {
      const exact = mapped.find(
        (p) => p.portName.toLowerCase() === preferredSerialPortName.toLowerCase()
      );
      if (exact) {
        callback(exact.portId);
        return;
      }
    }

    if (mapped.length === 1) {
      callback(mapped[0].portId);
      return;
    }

    callback('');
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    }
  });

  // Load from our local server instead of a file:// path
  mainWindow.loadURL(`http://localhost:${PORT}`);
}

app.whenReady().then(() => {
  setupSerialPermissions();
  server.listen(PORT, () => {
    createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
