import { ButtonComponent, DropdownComponent, ToggleComponent } from './obsidian-controls';
import { SliderComponent, TextAreaComponent, TextComponent } from './obsidian-inputs';

export class Setting {
  settingEl: HTMLElement;
  infoEl: HTMLElement;
  nameEl: HTMLElement;
  descEl: HTMLElement;
  controlEl: HTMLElement;

  constructor(containerEl: HTMLElement) {
    this.settingEl = containerEl.createDiv({ cls: 'setting-item' });
    this.infoEl = this.settingEl.createDiv({ cls: 'setting-item-info' });
    this.nameEl = this.infoEl.createDiv({ cls: 'setting-item-name' });
    this.descEl = this.infoEl.createDiv({ cls: 'setting-item-description' });
    this.controlEl = this.settingEl.createDiv({ cls: 'setting-item-control' });
  }
  setName(name: string): this {
    this.nameEl.setText(name);
    return this;
  }
  setDesc(desc: string): this {
    this.descEl.setText(desc);
    return this;
  }
  setHeading(): this {
    this.settingEl.addClass('setting-item-heading');
    return this;
  }
  addText(cb: (c: TextComponent) => void): this {
    cb(new TextComponent(this.controlEl));
    return this;
  }
  addTextArea(cb: (c: TextAreaComponent) => void): this {
    cb(new TextAreaComponent(this.controlEl));
    return this;
  }
  addToggle(cb: (c: ToggleComponent) => void): this {
    cb(new ToggleComponent(this.controlEl));
    return this;
  }
  addSlider(cb: (c: SliderComponent) => void): this {
    cb(new SliderComponent(this.controlEl));
    return this;
  }
  addDropdown(cb: (c: DropdownComponent) => void): this {
    cb(new DropdownComponent(this.controlEl));
    return this;
  }
  addButton(cb: (c: ButtonComponent) => void): this {
    cb(new ButtonComponent(this.controlEl));
    return this;
  }
}

export class PluginSettingTab {
  containerEl = document.createElement('div');
  constructor(
    public app: unknown,
    public plugin: unknown,
  ) {}
  display(): void {}
  hide(): void {
    this.containerEl.empty();
  }
}
