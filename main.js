const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

const runScraper = require("./scrapersteamrip");

const createWindow = () => {
  const win = new BrowserWindow({
    width: 800,
    height: 600,
    webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        sandbox: false,
        contextIsolation: true,
        nodeIntegration: false,
    }
  });

  win.loadFile('index.html');
  win.webContents.openDevTools();
};

app.whenReady().then(createWindow);

// ipcMain.handle("run-scraper", async () => {
//     try {
//         await runScraper();
//         return "Scraper completed";
//     } catch (err) {
//         return err.message;
//     }
// });

ipcMain.handle("run-scraper", async (event, query) => {
    console.log("IPC RECEIVED IN MAIN", query);
    await runScraper(query);
    return "done";
});
