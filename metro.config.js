const { getDefaultConfig } = require('expo/metro-config');

// Keeps Expo from reading folders that aren't part of the app.
const config = getDefaultConfig(__dirname);
const here = __dirname.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
config.resolver.blockList = [config.resolver.blockList ?? [], new RegExp(`^${here}[\\\\/](server|data|pipeline|old|\\.venv)[\\\\/].*`)].flat();
module.exports = config;
