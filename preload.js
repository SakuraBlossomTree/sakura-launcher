const { contextBridge, ipcRenderer } = require('electron');
const fs = require('fs');
const path = require('path');

contextBridge.exposeInMainWorld('api', {
    getGames: () => {
        const filePath = path.resolve(__dirname, 'games.json');
        const data = fs.readFileSync(filePath, "utf-8");
        return JSON.parse(data);
    },

    runScraper: (query) => ipcRenderer.invoke("run-scraper", query)
});

console.log("Preload loaded");