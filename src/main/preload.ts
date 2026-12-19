import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge } from '../shared'

const bridge: Bridge = {
  settings: () => ipcRenderer.invoke('settings'),
  key: (value, gateway) => ipcRenderer.invoke('key', value, gateway),
  clear: () => ipcRenderer.send('clear'),
  clearMarker: () => ipcRenderer.send('clear-marker'),
  openLive: () => ipcRenderer.invoke('live-open'),
  audio: (samples) => ipcRenderer.send('audio', samples),
  closeLive: () => ipcRenderer.send('live-close'),
  onHalt(callback) {
    ipcRenderer.on('halt', callback)
    return () => {
      ipcRenderer.off('halt', callback)
    }
  },
  onLive(callback) {
    const listener = (_event: unknown, update: Parameters<typeof callback>[0]) => callback(update)
    ipcRenderer.on('live', listener)
    return () => {
      ipcRenderer.off('live', listener)
    }
  },
  targets: () => ipcRenderer.invoke('targets'),
  desktop: () => ipcRenderer.invoke('desktop'),
  folder: () => ipcRenderer.invoke('folder'),
  resize: (height) => ipcRenderer.send('resize', height),
  hide: () => ipcRenderer.send('hide'),
  quit: () => ipcRenderer.send('quit'),
  start: (request) => ipcRenderer.invoke('start', request),
  stop: () => ipcRenderer.send('stop'),
  answer: (id, yes) => ipcRenderer.send('answer', id, yes),
  speech: (samples) => ipcRenderer.invoke('speech', samples),
  cancelSpeech: () => ipcRenderer.send('cancelSpeech'),
  onProgress(callback) {
    const listener = (_event: unknown, update: Parameters<typeof callback>[0]) => callback(update)
    ipcRenderer.on('progress', listener)
    return () => {
      ipcRenderer.off('progress', listener)
    }
  },
  onFocus(callback) {
    ipcRenderer.on('focus-input', callback)
    return () => {
      ipcRenderer.off('focus-input', callback)
    }
  },
}
contextBridge.exposeInMainWorld('glide', bridge)
