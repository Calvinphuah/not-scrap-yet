import type Phaser from 'phaser';

declare global {
  interface Window {
    /** true when the address has ?debug: exposes the hooks below for automated tests */
    __debug?: boolean;
    __game?: Phaser.Game;
    __atlasUsed?: number;
  }
}

export {};
