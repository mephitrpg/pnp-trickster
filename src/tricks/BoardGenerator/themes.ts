const imageBaseUrl = new URL(`${import.meta.env.BASE_URL}board-generator/`, document.baseURI);

// Theme entries are CSS colors or image URLs loaded by the drawing runtime.
export const boardThemes = {
    'Wood': {
        light: new URL('images/chessboard-wood-tile-light.png', imageBaseUrl).href,
        mid: new URL('images/chessboard-wood-tile-mid.jpg', imageBaseUrl).href,
        dark: new URL('images/chessboard-wood-tile-dark.png', imageBaseUrl).href,
        grid: '#7b4a27',
        boardBorder: '#7b4a27'
    },
    'Black': { light: '#ffffff', mid: '#b0b0b0', dark: '#000000', grid: '#000000', boardBorder: '#000000' },
    'Gray': { light: '#ffffff', mid: '#d7d7d7', dark: '#acacac', grid: '#acacac', boardBorder: '#acacac' },
    'Light gray': { light: '#ffffff', mid: '#ebebeb', dark: '#d6d6d6', grid: '#acacac', boardBorder: '#acacac' },
    'Red': { light: '#ffffff', mid: '#e58a8a', dark: '#aa0000', grid: '#aa0000', boardBorder: '#aa0000' },
    'Green': { light: '#ffffff', mid: '#80c5a2', dark: '#008a44', grid: '#008a44', boardBorder: '#008a44' },
    'Wikipedia': { light: '#ffce9e', mid: '#e8ab6f', dark: '#d18b47', grid: '#d18b47', boardBorder: '#d18b47' },
    'LiChess.org': { light: '#f0d9b5', mid: '#d9b58a', dark: '#b58863', grid: '#b58863', boardBorder: '#b58863' },
    'Chess.com': { light: '#ebecd0', mid: '#aebd91', dark: '#739552', grid: '#739552', boardBorder: '#739552' },
    'HexChess.com': { light: '#a5c8df', mid: '#80b1d0', dark: '#4180a9', grid: '#4180a9', boardBorder: '#4180a9' }
    
};
