<script setup lang="ts">
export interface SegOption<T extends string | number = string | number> {
  value: T
  label: string
  desc?: string
  disabled?: boolean
}
const props = withDefaults(defineProps<{
  options: SegOption[]
  modelValue?: string | number | null
  /** 覆盖高亮判定：预设组用（5 个字段全等才算命中，无法用 === 比较） */
  activeValue?: string | number | null
  disabled?: boolean
  ariaLabel?: string
}>(), { modelValue: null, activeValue: null, disabled: false })

const emit = defineEmits<{ 'update:modelValue': [value: string | number] }>()
const isActive = (o: SegOption) =>
  props.activeValue !== null ? props.activeValue === o.value : props.modelValue === o.value
</script>

<template>
  <div class="ui-segmented" role="group" :aria-label="ariaLabel">
    <button
      v-for="opt in options"
      :key="String(opt.value)"
      type="button"
      class="ui-seg"
      :class="isActive(opt) ? 'ui-seg--active' : 'ui-seg--idle'"
      :title="opt.desc"
      :disabled="disabled || opt.disabled"
      :aria-pressed="isActive(opt)"
      @click="emit('update:modelValue', opt.value)"
    >{{ opt.label }}</button>
  </div>
</template>
