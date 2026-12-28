'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('quotaDesktop',Object.freeze({
  fold:()=>ipcRenderer.send('dashboard:fold'),
  select:(owner,fx)=>ipcRenderer.send('dashboard:select',owner,fx),
  command:handler=>ipcRenderer.on('dashboard:command',(_e,cmd)=>handler(cmd)),
  read:force=>ipcRenderer.invoke('quota:read',force===true),
  save:csv=>ipcRenderer.invoke('quota:export',csv)
}));