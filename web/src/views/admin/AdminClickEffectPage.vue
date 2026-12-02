<script lang="ts">
import { defineComponent } from 'vue';
import { useSettingsPageModel } from '../../composables/admin/useSettingsPageModel';
import AppIcon from '../../components/ui/AppIcon.vue';
import ToggleSwitch from '../../components/ui/ToggleSwitch.vue';
import AlbumLayoutEditor from '../../components/admin/AlbumLayoutEditor.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';

/** 从站点设置拆出的独立配置页，状态与其他配置页共享同一份单例模型。 */
export default defineComponent({
  name: 'AdminClickEffectPage',
  components: { AppIcon, ToggleSwitch, AlbumLayoutEditor, UiSegmented },
  setup() {
    return useSettingsPageModel();
  },
});
</script>

<template>
  <section class="admin-page">
    <h2 class="mb-4 font-semibold">点击特效</h2>
    <div class="space-y-5">
          <div class="rounded-xl border border-slate-200 bg-white p-5 text-sm dark:border-slate-700 dark:bg-slate-900">
            <div class="flex items-center justify-between">
              <div>
                <p class="font-medium">云雾特效按钮</p>
                <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">开启后全站按钮变为 WebGL 液态玻璃胶囊</p>
              </div>
              <ToggleSwitch
                :model-value="fancyButtons"
                :disabled="settingsSaving"
                @update:model-value="toggleSetting('fancyButtons')"
              />
            </div>
          </div>

          <div class="rounded-xl border border-slate-200 bg-white p-5 text-sm dark:border-slate-700 dark:bg-slate-900">
            <div class="mb-3 flex items-center justify-between gap-3">
              <div class="flex items-center gap-2">
                <AppIcon name="sparkle" class="size-4" :style="{ color: 'var(--accent-1)' }" />
                <p class="font-semibold">点击页面效果</p>
              </div>
              <div class="flex items-center gap-2.5">
                <span class="text-xs font-medium" :class="clickEffectEnabled ? 'text-slate-600 dark:text-slate-300' : 'text-slate-400 dark:text-slate-500'">
                  {{ clickEffectEnabled ? '已开启' : '已关闭' }}
                </span>
                <ToggleSwitch
                  :model-value="clickEffectEnabled"
                  @update:model-value="toggleClickEffect(!clickEffectEnabled)"
                />
              </div>
            </div>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              点击页面任意位置触发的粒子动画，可调节形态、大小与灯光
            </p>
            <!-- 关闭时的提示 -->
            <div
              v-if="!clickEffectEnabled"
              class="mt-3 flex items-start gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
            >
              <AppIcon name="alert-circle" class="mt-px size-3.5 shrink-0" />
              <span>当前已关闭，前台点击不会出现粒子。下方参数会保留，重新开启即恢复原样。</span>
            </div>

            <!-- 参数区：关闭时置灰且禁用交互 -->
            <div
              class="transition-opacity duration-200"
              :class="clickEffectEnabled ? 'opacity-100' : 'pointer-events-none opacity-45'"
              :aria-disabled="!clickEffectEnabled"
            >
            <!-- 形态：卡片选择 -->
            <div class="mt-4">
              <label class="mb-2 flex items-center gap-1.5 text-xs font-medium">
                <AppIcon name="wand" class="size-3.5" />
                粒子形态
              </label>
              <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <button
                  v-for="opt in CLICK_EFFECT_OPTIONS"
                  :key="opt.value"
                  type="button"
                  :disabled="settingsSaving"
                  :title="opt.desc"
                  class="flex items-center gap-2 rounded-xl border-0 px-3 py-2.5 text-left transition-all ring-1 ring-inset disabled:opacity-50"
                  :class="
                    clickEffect === opt.value
                      ? 'text-white shadow-sm ring-transparent'
                      : 'ring-slate-200 hover:ring-slate-300 dark:ring-slate-600 dark:hover:ring-slate-500'
                  "
                  :style="
                    clickEffect === opt.value
                      ? { background: 'linear-gradient(135deg, var(--accent-1), var(--accent-2))' }
                      : undefined
                  "
                  @click="setClickEffect(opt.value)"
                >
                  <AppIcon :name="opt.icon" class="size-4 shrink-0" />
                  <span class="min-w-0">
                    <span class="block truncate text-xs font-medium">{{ opt.label }}</span>
                    <span class="block truncate text-[10px] opacity-70">{{ opt.desc }}</span>
                  </span>
                </button>
              </div>
            </div>

            <!-- 自定义图片上传 -->
            <div v-if="clickEffect === 'custom'" class="mt-3">
              <label class="inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-600 transition-colors hover:border-cyan-400 hover:text-cyan-600 dark:border-slate-600 dark:text-slate-300 dark:hover:text-cyan-400">
                <input type="file" accept="image/*" class="hidden" :disabled="settingsSaving"
                  @change="(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) handleClickImageUpload(f); }" />
                <AppIcon name="upload" class="size-4" />
                {{ customClickImage ? '更换图片（≤2MB）' : '上传图片（建议 64×64px，≤2MB）' }}
              </label>
              <div v-if="customClickImage" class="mt-2 flex items-center gap-2">
                <img :src="customClickImage" alt="预览" class="h-8 w-8 rounded border border-slate-200 object-contain dark:border-slate-600" />
                <button type="button" class="inline-flex items-center gap-1 text-xs text-rose-500 hover:text-rose-600" :disabled="settingsSaving"
                  @click="updateSettings({ customClickImage: '', clickEffect: 'hearts' })">
                  <AppIcon name="trash" class="size-3.5" />
                  移除
                </button>
              </div>
            </div>

            <div class="my-4 border-t border-slate-200 dark:border-slate-700" />

            <!-- 粒子大小 -->
            <div>
              <div class="flex items-center justify-between text-xs">
                <label class="inline-flex items-center gap-1.5 font-medium">
                  <AppIcon name="maximize" class="size-3.5" />
                  粒子大小
                </label>
                <span class="tabular-nums text-slate-500 dark:text-slate-400">{{ clickEffectSize.toFixed(2) }}×</span>
              </div>
              <input
                type="range"
                min="0.4"
                max="3"
                step="0.05"
                :value="clickEffectSize"
                class="mt-2 w-full accent-[rgb(var(--accent-1-rgb))]"
                :disabled="settingsSaving"
                @input="(e) => { clickEffectSize = Number((e.target as HTMLInputElement).value); }"
                @change="(e) => saveClickOption({ clickEffectSize: Number((e.target as HTMLInputElement).value) })"
              />
              <div class="mt-1 flex justify-between text-[11px] text-slate-400">
                <span>0.4× {{ $t('admin.effectSizeFine') }}</span><span>1× {{ $t('admin.effectSizeDefault') }}</span><span>3× {{ $t('admin.effectSizeExaggerated') }}</span>
              </div>
            </div>

            <!-- 灯光样式 -->
            <div class="mt-5">
              <label class="mb-2 flex items-center gap-1.5 text-xs font-medium">
                <AppIcon name="lightbulb" class="size-3.5" />
                灯光样式
              </label>
              <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <button
                  v-for="g in GLOW_OPTIONS"
                  :key="g.value"
                  type="button"
                  :disabled="settingsSaving"
                  :title="g.desc"
                  class="rounded-xl border-0 px-3 py-2 text-left transition-all ring-1 ring-inset disabled:opacity-50"
                  :class="
                    clickEffectGlow === g.value
                      ? 'ring-2 ring-[rgb(var(--accent-1-rgb))]'
                      : 'ring-slate-200 hover:ring-slate-300 dark:ring-slate-600 dark:hover:ring-slate-500'
                  "
                  @click="saveClickOption({ clickEffectGlow: g.value }, '灯光样式已更新')"
                >
                  <span class="flex items-center gap-1.5">
                    <span
                      class="size-3 shrink-0 rounded-full"
                      :style="{
                        background: 'rgb(var(--accent-1-rgb))',
                        boxShadow:
                          g.value === 'none' ? 'none'
                          : g.value === 'soft' ? '0 0 4px rgba(var(--accent-1-rgb), .6)'
                          : g.value === 'strong' ? '0 0 8px rgba(var(--accent-1-rgb), .9)'
                          : '0 0 6px rgba(var(--accent-1-rgb), 1), 0 0 14px rgba(var(--accent-1-rgb), .7)',
                      }"
                    />
                    <span class="text-xs font-medium">{{ g.label }}</span>
                    <AppIcon
                      v-if="clickEffectGlow === g.value"
                      name="check"
                      class="ml-auto size-3"
                      :style="{ color: 'rgb(var(--accent-1-rgb))' }"
                    />
                  </span>
                  <span class="mt-0.5 block text-[10px] text-slate-400">{{ g.desc }}</span>
                </button>
              </div>
            </div>

            <!-- 发光强度（选「无发光」时隐藏，因为无意义） -->
            <div v-if="clickEffectGlow !== 'none'" class="mt-4">
              <div class="flex items-center justify-between text-xs">
                <label class="inline-flex items-center gap-1.5 font-medium">
                  <AppIcon name="sun" class="size-3.5" />
                  发光强度
                </label>
                <span class="tabular-nums text-slate-500 dark:text-slate-400">{{ clickEffectGlowIntensity }}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                :value="clickEffectGlowIntensity"
                class="mt-2 w-full accent-[rgb(var(--accent-1-rgb))]"
                :disabled="settingsSaving"
                @input="(e) => { clickEffectGlowIntensity = Number((e.target as HTMLInputElement).value); }"
                @change="(e) => saveClickOption({ clickEffectGlowIntensity: Number((e.target as HTMLInputElement).value) })"
              />
              <div class="mt-1 flex justify-between text-[11px] text-slate-400">
                <span>{{ $t('admin.glowSoft') }}</span><span>{{ $t('admin.glowStrong') }}</span>
              </div>
            </div>

            <!-- 多彩 -->
            <div class="mt-5 flex items-center justify-between gap-4 rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-700">
              <div class="min-w-0">
                <p class="flex items-center gap-1.5 text-xs font-medium">
                  <AppIcon name="palette" class="size-3.5" />
                  多彩配色
                </p>
                <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {{ clickEffectMulticolor ? '随机彩虹色，活泼' : '仅用站点主题色，统一克制' }}
                </p>
              </div>
              <ToggleSwitch
                :model-value="clickEffectMulticolor"
                :disabled="settingsSaving"
                @update:model-value="(v) => saveClickOption({ clickEffectMulticolor: v }, '配色已更新')"
              />
            </div>
            </div>
            <!-- /参数区 -->
          </div>
    </div>
  </section>
</template>
