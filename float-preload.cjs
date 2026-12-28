'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('quotaFloat',{
 action:name=>ipcRenderer.send('bar:action',name),
 update:handler=>ipcRenderer.on('bar:data',(_e,payload)=>handler(payload))
});