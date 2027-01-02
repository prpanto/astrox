<script setup lang="ts">
import type { AiStatus, AskStarsMessage, AskStarsResponse } from "~~/shared/types/astral";

const open = defineModel<boolean>("open", { default: false });

const { aiStatus, indexing } = defineProps<{
  aiStatus: AiStatus | null;
  indexing: boolean;
}>();

const emit = defineEmits<{
  selectRepo: [repoId: string];
  startIndex: [];
  stopIndex: [];
}>();

const question = shallowRef("");
const asking = shallowRef(false);
const errorMessage = shallowRef<string | null>(null);
const messages = ref<AskStarsMessage[]>([]);
const scrollRef = useTemplateRef<HTMLElement>("messagesScroll");

const starterPrompts = [
  "Recommend a modern full-stack setup from my starred repos",
  "Compare my best UI component libraries and their trade-offs",
  "Which of my starred repos are best for PDF, charts, or data visualization?",
  "Ποια από τα starred AI / LLM εργαλεία μου αξίζει να δοκιμάσω;",
];

async function sendQuestion(customPrompt?: string) {
  const text = (customPrompt ?? question.value).trim();
  if (!text || asking.value) return;

  errorMessage.value = null;
  question.value = "";

  const historySnapshot = messages.value.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  messages.value.push({
    role: "user",
    content: text,
  });

  await nextTick();
  scrollRef.value?.scrollTo({ top: scrollRef.value.scrollHeight, behavior: "smooth" });

  asking.value = true;
  try {
    const res = await $fetch<AskStarsResponse>("/api/ai/ask", {
      method: "POST",
      body: {
        question: text,
        history: historySnapshot,
      },
    });

    messages.value.push({
      role: "assistant",
      content: res.answer,
      sources: res.sources,
    });
  } catch (err) {
    const msg =
      (err as { data?: { statusMessage?: string }; message?: string })?.data?.statusMessage ||
      (err instanceof Error ? err.message : "Could not generate an answer.");
    errorMessage.value = msg;
    messages.value.pop();
    question.value = text;
  } finally {
    asking.value = false;
    await nextTick();
    scrollRef.value?.scrollTo({ top: scrollRef.value.scrollHeight, behavior: "smooth" });
  }
}

function openSourceRepo(repoId: string) {
  emit("selectRepo", repoId);
  open.value = false;
}

function clearChat() {
  messages.value = [];
  errorMessage.value = null;
}
</script>

<template>
  <UModal
    v-model:open="open"
    title="Ask My Stars"
    description="RAG assistant grounded exclusively in your starred GitHub repositories — ask questions, compare tools, or build a stack."
    :ui="{ content: 'max-w-3xl' }"
  >
    <template #body>
      <div class="flex flex-col gap-4">
        <!-- Index status bar -->
        <div
          v-if="aiStatus"
          class="rounded-lg border border-default bg-elevated/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div class="flex items-center gap-2">
            <UIcon
              :name="indexing ? 'i-lucide-loader-circle' : 'i-lucide-database'"
              class="size-3.5 text-primary shrink-0"
              :class="indexing ? 'animate-spin' : ''"
            />
            <span class="text-muted tabular-nums">
              Indexed:
              <strong class="text-highlighted">{{ aiStatus.indexedRepos.toLocaleString() }}</strong>
              / {{ aiStatus.totalRepos.toLocaleString() }} repos
              <span class="text-muted/75"> · {{ aiStatus.chatModel }}</span>
            </span>
          </div>

          <div class="flex items-center gap-1.5">
            <UButton
              v-if="indexing"
              label="Pause"
              size="xs"
              color="neutral"
              variant="soft"
              @click="emit('stopIndex')"
            />
            <UButton
              v-else-if="aiStatus.pendingRepos > 0"
              :label="`Index ${aiStatus.pendingRepos.toLocaleString()} remaining`"
              icon="i-lucide-zap"
              size="xs"
              color="primary"
              variant="soft"
              @click="emit('startIndex')"
            />
            <UButton
              v-if="messages.length > 0"
              label="Clear"
              icon="i-lucide-trash-2"
              size="xs"
              color="neutral"
              variant="ghost"
              @click="clearChat"
            />
          </div>
        </div>

        <UAlert
          v-if="errorMessage"
          color="error"
          variant="subtle"
          icon="i-lucide-alert-circle"
          :description="errorMessage"
        />

        <!-- Conversation Thread -->
        <div
          ref="messagesScroll"
          class="min-h-[260px] max-h-[52vh] overflow-y-auto space-y-4 pr-1"
        >
          <div v-if="messages.length === 0" class="py-4 space-y-3">
            <p class="text-xs font-medium text-muted">Try asking:</p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                v-for="prompt in starterPrompts"
                :key="prompt"
                type="button"
                class="text-left text-xs p-3 rounded-lg border border-default bg-elevated/40 hover:bg-elevated hover:border-primary/50 text-toned transition-colors"
                :disabled="asking || (aiStatus?.indexedRepos ?? 0) === 0"
                @click="sendQuestion(prompt)"
              >
                <UIcon name="i-lucide-sparkles" class="size-3.5 text-primary inline mr-1.5" />
                {{ prompt }}
              </button>
            </div>
          </div>

          <div
            v-for="(msg, idx) in messages"
            :key="idx"
            class="space-y-2"
          >
            <div
              v-if="msg.role === 'user'"
              class="ml-auto max-w-[85%] rounded-xl bg-primary/15 border border-primary/25 px-3.5 py-2.5 text-sm text-highlighted"
            >
              {{ msg.content }}
            </div>

            <div
              v-else
              class="rounded-xl border border-default bg-elevated/40 p-4 space-y-3"
            >
              <DashboardMarkdownView :content="msg.content" />

              <div v-if="msg.sources?.length" class="pt-2 border-t border-default/60 space-y-1.5">
                <p class="text-[11px] font-medium text-muted">
                  Matched repositories ({{ msg.sources.length }})
                </p>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="src in msg.sources.slice(0, 8)"
                    :key="src.repoId"
                    type="button"
                    class="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs bg-default border border-default hover:border-primary/60 text-toned hover:text-primary transition-colors"
                    @click="openSourceRepo(src.repoId)"
                  >
                    <UIcon name="i-lucide-git-branch" class="size-3 shrink-0" />
                    <span class="font-mono">{{ src.fullName }}</span>
                    <span class="text-[10px] text-muted tabular-nums">
                      {{ Math.round(src.similarity * 100) }}%
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div
            v-if="asking"
            class="rounded-xl border border-default bg-elevated/40 p-4 space-y-2"
          >
            <div class="flex items-center gap-2 text-xs text-primary">
              <UIcon name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
              Searching your vector index & generating answer...
            </div>
            <USkeleton class="h-4 w-3/4" />
            <USkeleton class="h-4 w-full" />
            <USkeleton class="h-4 w-2/3" />
          </div>
        </div>

        <!-- Prompt Input -->
        <form class="flex items-center gap-2 pt-1" @submit.prevent="sendQuestion()">
          <UInput
            v-model="question"
            icon="i-lucide-sparkles"
            placeholder="Ask anything about your stars or request a stack recommendation..."
            size="md"
            class="flex-1"
            :disabled="asking"
          />
          <UButton
            type="submit"
            label="Ask"
            icon="i-lucide-send"
            color="primary"
            :loading="asking"
            :disabled="question.trim().length < 2"
          />
        </form>
      </div>
    </template>
  </UModal>
</template>
