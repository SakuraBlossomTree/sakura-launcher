document.addEventListener("DOMContentLoaded", async () => {

    if (!window.api || !window.api.getGames) {
        console.error("API not available.");
        return;
    }

    const container = document.querySelector(".game-grid");

    if (!container) {
        console.error("Element with class 'game-grid' not found.");
        return;
    }

    async function renderGames() {
        try {
            const games = await window.api.getGames();

            container.innerHTML = "";

            games.forEach(game => {
                const card = document.createElement("div");
                card.classList.add("game-card");

                const title = document.createElement("h2");
                title.textContent = game.title;

                const image = document.createElement("img");
                image.src = game.thumbnail;
                image.alt = `${game.title} Thumbnail`;

                const button = document.createElement("button");
                button.textContent = "Play";

                button.addEventListener("click", () => {
                    window.api.launchGame(game.path);
                });

                card.appendChild(image);
                card.appendChild(title);
                card.appendChild(button);

                container.appendChild(card);
            });

        } catch (err) {
            console.error("Error rendering games:", err);
        }
    }

    await renderGames();

    const searchInput = document.getElementById("searchInput");
    const scraperButton = document.getElementById("scrapeButton");

    if (scraperButton) {
        scraperButton.addEventListener("click", async () => {
            const query = searchInput.value.trim();
            console.log("Running scraper...", query);
            await window.api.runScraper(query);
            await renderGames();
        });
    }

});
