'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('quotaDesktop',Object.freeze({
  read:force=>ipcRenderer.invoke('quota:read',force===true),
  save:csv=>ipcRenderer.invoke('quota:export',csv)
}));