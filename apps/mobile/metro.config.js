// Metro configuration for a workspace package inside the monorepo.
//
// Metro does not follow symlinks or look outside the app directory by default,
// so without this the app cannot resolve @chitchat/* or the hoisted
// node_modules at the repository root.

const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Watch the whole workspace so edits to packages/* trigger a reload.
config.watchFolders = [workspaceRoot];

// Resolve from the app first, then the hoisted root.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// npm workspaces hoist most packages to the root; without this Metro can end up
// with two copies of React, which breaks hooks at runtime.
config.resolver.disableHierarchicalLookup = true;

module.exports = config;
