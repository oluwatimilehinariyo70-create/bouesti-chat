
"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import MobileNav from "@/components/MobileNav";

type Student = {
  id: string;
  fullName: string;
  department: string;
  level: string;
  matricNumber: string;
  profileImageUrl: string | null;
  unreadCount: number;
  lastActiveAt: string | null;
  isOnline: boolean;
};

type ChatMessage = {
  id: string;
  content: string;
  senderId: string;
  receiverId: string;
  createdAt: string;
  readAt: string | null;
  type?: "TEXT" | "IMAGE" | "VOICE";
  mediaUrl?: string | null;
  mediaMimeType?: string | null;
  sender: {
    id: string;
    fullName: string;
    profileImageUrl: string | null;
  };
  receiver: {
    id: string;
    fullName: string;
    profileImageUrl: string | null;
  };
  replyTo?: {
    id: string;
    content: string;
    type: "TEXT" | "IMAGE" | "VOICE";
    mediaUrl: string | null;
    mediaMimeType: string | null;
    sender: {
      id: string;
      fullName: string;
    };
  } | null;
  reactions?: Array<{
    id: string;
    studentId: string;
    emoji: string;
  }>;
};

type ChatActivity = {
  type: "TYPING" | "RECORDING" | "IMAGE";
  updatedAt: string;
} | null;

const quickReactions = ["❤️", "😂", "😮", "😢", "👍", "🔥", "🙏"];

function Avatar({
  name,
  imageUrl,
  size = "normal",
  online,
}: {
  name: string;
  imageUrl?: string | null;
  size?: "small" | "normal" | "large";
  online?: boolean;
}) {
  const dimensions = {
    small: "h-9 w-9 text-xs",
    normal: "h-11 w-11 text-sm",
    large: "h-14 w-14 text-lg",
  };

  return (
    <div className="relative shrink-0">
      <div
        className={`${dimensions[size]} flex items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 font-bold text-white`}
      >
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt={name}
            className="h-full w-full object-cover"
          />
        ) : (
          name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase() ?? "")
            .join("") || "S"
        )}
      </div>
      {online !== undefined && (
        <span
          className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white ${
            online ? "bg-emerald-500" : "bg-slate-300"
          }`}
          title={online ? "Online" : "Offline"}
          aria-label={online ? "Online" : "Offline"}
        />
      )}
    </div>
  );
}

function formatLastSeen(lastActiveAt: string | null, isOnline: boolean) {
  if (isOnline) return "Online";
  if (!lastActiveAt) return "Last seen unavailable";

  const value = new Date(lastActiveAt);
  if (Number.isNaN(value.getTime())) return "Last seen unavailable";

  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - value.getTime()) / 1000));
  if (elapsedSeconds < 60) return "Last seen just now";

  const minutes = Math.floor(elapsedSeconds / 60);
  if (minutes < 60) return `Last seen ${minutes} minute${minutes === 1 ? "" : "s"} ago`;

  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const time = value.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  if (value.toDateString() === yesterday.toDateString()) return `Last seen yesterday at ${time}`;
  if (value.toDateString() === today.toDateString()) return `Last seen today at ${time}`;

  return `Last seen ${value.toLocaleDateString([], {
    day: "numeric",
    month: "short",
    year: value.getFullYear() === today.getFullYear() ? undefined : "numeric",
  })} at ${time}`;
}

function formatTime(date: string) {
  return new Date(date).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDate(date: string) {
  const value = new Date(date);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (value.toDateString() === today.toDateString()) return "Today";
  if (value.toDateString() === yesterday.toDateString()) return "Yesterday";

  return value.toLocaleDateString([], {
    day: "numeric",
    month: "short",
    year: value.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });
}

function messagePreview(message: {
  content: string;
  type?: "TEXT" | "IMAGE" | "VOICE";
}) {
  if (message.type === "IMAGE") return "Image";
  if (message.type === "VOICE") return "Voice message";
  const value = message.content.trim();
  return value.length > 100 ? `${value.slice(0, 100)}…` : value;
}

export default function MessagesPage() {
  const [friends, setFriends] = useState<Student[]>([]);
  const [selectedFriendId, setSelectedFriendId] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [currentStudentId, setCurrentStudentId] = useState("");
  const [content, setContent] = useState("");
  const [search, setSearch] = useState("");
  const [loadingFriends, setLoadingFriends] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [chatActivity, setChatActivity] = useState<ChatActivity>(null);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [openReactionMessageId, setOpenReactionMessageId] = useState<string | null>(null);
  const [reactingMessageId, setReactingMessageId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const selectedFriendRef = useRef("");
  const initialLoadRef = useRef(true);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const recordingStartedRef = useRef(false);
  const recordingCancelledRef = useRef(false);
  const recordingSecondsRef = useRef(0);
  const pendingImageRef = useRef<File | null>(null);
  const notificationCursorRef = useRef<string | null>(null);
  const notifiedMessageIdsRef = useRef<Set<string>>(new Set());
  const notificationsInitializedRef = useRef(false);
  const heartbeatInFlightRef = useRef(false);
  const activityTargetRef = useRef("");
  const activityTypeRef = useRef<Exclude<ChatActivity, null>["type"] | null>(null);
  const activityRefreshTimerRef = useRef<number | null>(null);
  const typingStopTimerRef = useRef<number | null>(null);


  const selectedFriend =
    friends.find((friend) => friend.id === selectedFriendId) ?? null;

  const stopRecordingTimer = useCallback(() => {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  }, []);

  const releaseMicrophone = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const sendHeartbeat = useCallback(async () => {
    if (document.hidden || heartbeatInFlightRef.current) return;

    heartbeatInFlightRef.current = true;
    try {
      await fetch("/api/presence/heartbeat", {
        method: "POST",
        cache: "no-store",
      });
    } catch {
      // Presence is best effort and must not interrupt messaging.
    } finally {
      heartbeatInFlightRef.current = false;
    }
  }, []);

  const publishActivity = useCallback(
    async (friendId: string, type: Exclude<ChatActivity, null>["type"]) => {
      try {
        await fetch("/api/activity", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ friendId, type }),
        });
      } catch {
        // Activity is best effort and must not interrupt messaging.
      }
    },
    []
  );

  const stopActivity = useCallback((friendId = activityTargetRef.current) => {
    if (!friendId) return;

    if (activityRefreshTimerRef.current !== null) {
      window.clearInterval(activityRefreshTimerRef.current);
      activityRefreshTimerRef.current = null;
    }
    if (typingStopTimerRef.current !== null) {
      window.clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }

    if (activityTargetRef.current === friendId) {
      activityTargetRef.current = "";
      activityTypeRef.current = null;
    }

    void fetch("/api/activity", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ friendId }),
    }).catch(() => undefined);
  }, []);

  const startActivity = useCallback(
    (friendId: string, type: Exclude<ChatActivity, null>["type"]) => {
      if (!friendId) return;
      if (type === "TYPING" && activityTypeRef.current === "RECORDING") return;

      if (activityTargetRef.current !== friendId) {
        stopActivity();
        activityTargetRef.current = friendId;
        activityTypeRef.current = type;
        void publishActivity(friendId, type);
      } else if (activityTypeRef.current !== type) {
        activityTypeRef.current = type;
        void publishActivity(friendId, type);
      }

      if (activityRefreshTimerRef.current === null) {
        activityRefreshTimerRef.current = window.setInterval(() => {
          const target = activityTargetRef.current;
          const currentType = activityTypeRef.current;
          if (target && currentType) void publishActivity(target, currentType);
        }, 2500);
      }
    },
    [publishActivity, stopActivity]
  );

  const handleContentChange = useCallback(
    (value: string) => {
      setContent(value);
      if (!value.trim() || !selectedFriendRef.current) {
        stopActivity(selectedFriendRef.current);
        return;
      }

      startActivity(selectedFriendRef.current, "TYPING");
      if (typingStopTimerRef.current !== null) {
        window.clearTimeout(typingStopTimerRef.current);
      }
      typingStopTimerRef.current = window.setTimeout(
        () => stopActivity(selectedFriendRef.current),
        4500
      );
    },
    [startActivity, stopActivity]
  );

  const loadFriends = useCallback(async () => {
    try {
      const response = await fetch("/api/friend-requests", {
        cache: "no-store",
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to load friends.");
      }

      const list: Student[] = data.friends ?? [];
      setFriends(list);


      setSelectedFriendId((current) => {
        if (current && list.some((friend) => friend.id === current)) {
          return current;
        }

        const requestedFriendId = new URLSearchParams(window.location.search).get(
          "friendId"
        );
        if (requestedFriendId && list.some((friend) => friend.id === requestedFriendId)) {
          return requestedFriendId;
        }

        return list[0]?.id ?? "";
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load your friends."
      );
    } finally {
      setLoadingFriends(false);
    }
  }, []);

  const pollNotifications = useCallback(async () => {
    try {
      const query = notificationCursorRef.current
        ? `?after=${encodeURIComponent(notificationCursorRef.current)}`
        : "";
      const response = await fetch(`/api/messages/notifications${query}`, { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      const incoming = (data.messages ?? []) as Array<{
        id: string;
        content: string;
        type: "TEXT" | "IMAGE" | "VOICE";
        createdAt: string;
        sender: { id: string; fullName: string };
      }>;
      const isInitialPoll = !notificationsInitializedRef.current;

      for (const message of incoming) {
        notificationCursorRef.current = message.createdAt;
        if (isInitialPoll) {
          notifiedMessageIdsRef.current.add(message.id);
          continue;
        }
        if (notifiedMessageIdsRef.current.has(message.id)) continue;
        notifiedMessageIdsRef.current.add(message.id);
        if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") continue;

        const notification = new Notification(`New message from ${message.sender.fullName}`, {
          body: message.type === "IMAGE" ? "Sent you an image." : message.type === "VOICE" ? "Sent you a voice note." : message.content,
          tag: `bouesti-chat-message-${message.id}`,
        });
        notification.onclick = () => {
          window.focus();
          window.location.href = `/messages?friendId=${encodeURIComponent(message.sender.id)}`;
          notification.close();
        };
      }

      if (incoming.length === 0 && !notificationCursorRef.current) {
        notificationCursorRef.current = new Date().toISOString();
      }
      notificationsInitializedRef.current = true;
      if (notifiedMessageIdsRef.current.size > 500) {
        notifiedMessageIdsRef.current = new Set([...notifiedMessageIdsRef.current].slice(-250));
      }
    } catch {
      // Notification polling is best effort and must not affect messaging.
    }
  }, []);

  const loadMessages = useCallback(
    async (friendId: string, showLoader = false) => {
      if (!friendId) {
        setMessages([]);
        setChatActivity(null);
        messagesRef.current = [];
        return;
      }

      if (showLoader) setLoadingMessages(true);

      try {
        const response = await fetch(
          `/api/messages?friendId=${encodeURIComponent(friendId)}`,
          { cache: "no-store" }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Unable to load messages.");
        }

        if (selectedFriendRef.current !== friendId) return;

        const nextMessages: ChatMessage[] = data.messages ?? [];
        setChatActivity((data.activity ?? null) as ChatActivity);
        const previousLastId = messagesRef.current.at(-1)?.id;
        const nextLastId = nextMessages.at(-1)?.id;

        messagesRef.current = nextMessages;
        setMessages(nextMessages);

        setFriends((current) =>
          current.map((friend) =>
            friend.id === friendId
              ? { ...friend, unreadCount: 0 }
              : friend
          )
        );

        if (initialLoadRef.current || previousLastId !== nextLastId) {
          bottomRef.current?.scrollIntoView({
            behavior: initialLoadRef.current ? "auto" : "smooth",
          });
        }

        initialLoadRef.current = false;
        setError("");
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to load messages."
        );
      } finally {
        if (showLoader) setLoadingMessages(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadFriends();
    const timer = window.setInterval(() => void loadFriends(), 10000);
    return () => window.clearInterval(timer);
  }, [loadFriends]);

  useEffect(() => {
    void sendHeartbeat();
    const timer = window.setInterval(() => void sendHeartbeat(), 25000);
    const refreshPresence = () => {
      if (!document.hidden) {
        void sendHeartbeat();
        void loadFriends();
      } else {
        stopActivity();
      }
    };

    document.addEventListener("visibilitychange", refreshPresence);
    window.addEventListener("focus", refreshPresence);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshPresence);
      window.removeEventListener("focus", refreshPresence);
    };
  }, [loadFriends, sendHeartbeat, stopActivity]);

  useEffect(() => {
    void pollNotifications();
    const timer = window.setInterval(() => void pollNotifications(), 5000);
    const refreshOnReturn = () => {
      if (!document.hidden) {
        void loadFriends();
        if (selectedFriendRef.current) void loadMessages(selectedFriendRef.current);
      }
    };
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [loadFriends, loadMessages, pollNotifications]);

  useEffect(() => {
    const previousActivityTarget = activityTargetRef.current;
    if (previousActivityTarget && previousActivityTarget !== selectedFriendId) {
      stopActivity(previousActivityTarget);
    }

    selectedFriendRef.current = selectedFriendId;
    initialLoadRef.current = true;
    messagesRef.current = [];
    setMessages([]);
    setReplyingTo(null);

    if (!selectedFriendId) {
      setChatActivity(null);
      return;
    }

    void loadMessages(selectedFriendId, true);

    const timer = window.setInterval(
      () => void loadMessages(selectedFriendId),
      3000
    );

    return () => {
      window.clearInterval(timer);
      if (activityTargetRef.current === selectedFriendId) {
        stopActivity(selectedFriendId);
      }
    };
  }, [selectedFriendId, loadMessages, stopActivity]);

  useEffect(() => {
    let active = true;

    async function loadCurrentStudent() {
      try {
        const response = await fetch("/api/auth/me", {
          cache: "no-store",
        });

        if (!response.ok) return;

        const data = await response.json();

        if (active) {
          setCurrentStudentId(data.student?.id ?? data.id ?? "");
        }
      } catch {
        // The current student ID is optional for rendering.
      }
    }

    void loadCurrentStudent();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      stopRecordingTimer();

      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        recorderCancelledCleanup(recorder);
      }

      releaseMicrophone();

      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview, releaseMicrophone, stopRecordingTimer]);

  function recorderCancelledCleanup(recorder: MediaRecorder) {
    try {
      recorder.stop();
    } catch {
      // The recorder may already have stopped.
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const messageContent = content.trim();

    if (!messageContent || !selectedFriendId || sending) return;

    stopActivity(selectedFriendId);
    setSending(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiverId: selectedFriendId,
          content: messageContent,
          ...(replyingTo ? { replyToMessageId: replyingTo.id } : {}),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to send message.");
      }

      setContent("");
      setReplyingTo(null);
      await loadMessages(selectedFriendId);
      void loadFriends();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to send your message."
      );
    } finally {
      setSending(false);
    }
  }

  async function toggleReaction(messageId: string, emoji: string) {
    if (!currentStudentId || reactingMessageId) return;

    const previousMessages = messagesRef.current;
    const target = previousMessages.find((message) => message.id === messageId);
    if (!target) return;

    const previousReactions = target.reactions ?? [];
    const ownReaction = previousReactions.find(
      (reaction) => reaction.studentId === currentStudentId
    );
    const nextReactions = ownReaction?.emoji === emoji
      ? previousReactions.filter((reaction) => reaction.studentId !== currentStudentId)
      : [
          ...previousReactions.filter(
            (reaction) => reaction.studentId !== currentStudentId
          ),
          {
            id: `optimistic-${messageId}-${currentStudentId}`,
            studentId: currentStudentId,
            emoji,
          },
        ];
    const optimisticMessages = previousMessages.map((message) =>
      message.id === messageId ? { ...message, reactions: nextReactions } : message
    );

    messagesRef.current = optimisticMessages;
    setMessages(optimisticMessages);
    setOpenReactionMessageId(null);
    setReactingMessageId(messageId);
    setError("");

    try {
      const response = await fetch("/api/reactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId, emoji }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update reaction.");

      const reactions = data.reactions ?? [];
      const confirmedMessages = messagesRef.current.map((message) =>
        message.id === messageId ? { ...message, reactions } : message
      );
      messagesRef.current = confirmedMessages;
      setMessages(confirmedMessages);
    } catch (err) {
      messagesRef.current = previousMessages;
      setMessages(previousMessages);
      setError(err instanceof Error ? err.message : "Unable to update reaction.");
    } finally {
      setReactingMessageId(null);
    }
  }

  async function uploadMedia(file: File, type: "IMAGE" | "VOICE") {
    if (!selectedFriendId || uploadingMedia) return;

    setUploadingMedia(true);
    setError("");
    setNotice("");

    if (type === "IMAGE") startActivity(selectedFriendId, "IMAGE");

    try {
      const formData = new FormData();
      formData.append("receiverId", selectedFriendId);
      formData.append("type", type);
      formData.append("file", file);
      if (replyingTo) formData.append("replyToMessageId", replyingTo.id);

      const response = await fetch("/api/messages", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to upload media.");
      }

      setNotice(type === "IMAGE" ? "Image sent successfully." : "Voice note sent.");
      setReplyingTo(null);
      await loadMessages(selectedFriendId);
      void loadFriends();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to upload your media."
      );
    } finally {
      if (type === "IMAGE") stopActivity(selectedFriendId);
      setUploadingMedia(false);
    }
  }

  function onImageSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    // Allow choosing the same file again later.
    event.target.value = "";

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please select an image file.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("Images must be 5 MB or smaller.");
      return;
    }

    if (imagePreview) URL.revokeObjectURL(imagePreview);

    pendingImageRef.current = file;
    setImagePreview(URL.createObjectURL(file));
    setError("");
    setNotice("");
  }

  function cancelImage() {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(null);
    pendingImageRef.current = null;
  }

  async function sendSelectedImage() {
    const file = pendingImageRef.current;
    if (!file) return;

    await uploadMedia(file, "IMAGE");

    // Keep the preview if uploading failed so the user can retry.
    if (!error) {
      cancelImage();
    }
  }

  async function startVoiceRecording() {
    if (recording || uploadingMedia) return;

    setError("");
    setNotice("");

    if (
      typeof MediaRecorder === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setError(
        "Voice recording is not supported by this browser. Try an updated browser on localhost or HTTPS."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });

      streamRef.current = stream;
      audioChunksRef.current = [];
      recordingCancelledRef.current = false;
      recordingStartedRef.current = false;
      recordingSecondsRef.current = 0;
      setRecordingSeconds(0);

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/ogg",
      ];

      const supportedType = preferredTypes.find((type) =>
        MediaRecorder.isTypeSupported(type)
      );

      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        setError("Something went wrong while recording. Please try again.");
        stopActivity(selectedFriendId);
        stopRecordingTimer();
        releaseMicrophone();
        setRecording(false);
      };

      recorder.onstop = () => {
        const cancelled = recordingCancelledRef.current;
        const started = recordingStartedRef.current;
        const seconds = recordingSecondsRef.current;

        stopActivity(selectedFriendId);
        stopRecordingTimer();
        releaseMicrophone();
        setRecording(false);

        if (cancelled || !started) return;

        const mimeType =
          recorder.mimeType || audioChunksRef.current[0]?.type || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];

        if (blob.size === 0) {
          setError("No audio was recorded. Please try again.");
          return;
        }

        if (seconds < 1) {
          setError("Record for at least one second before sending.");
          return;
        }

        const extension = mimeType.includes("ogg")
          ? "ogg"
          : mimeType.includes("mp4")
            ? "m4a"
            : mimeType.includes("mpeg")
              ? "mp3"
              : "webm";

        const file = new File([blob], `voice-note.${extension}`, {
          type: mimeType,
        });

        void uploadMedia(file, "VOICE");
      };

      recorder.start();
      recordingStartedRef.current = true;
      setRecording(true);
      startActivity(selectedFriendId, "RECORDING");

      recordingTimerRef.current = window.setInterval(() => {
        recordingSecondsRef.current += 1;
        setRecordingSeconds(recordingSecondsRef.current);

        if (recordingSecondsRef.current >= 120) {
          const activeRecorder = recorderRef.current;
          if (activeRecorder?.state === "recording") {
            activeRecorder.stop();
          }
        }
      }, 1000);
    } catch (err) {
      stopActivity(selectedFriendId);
      releaseMicrophone();
      setRecording(false);

      setError(
        err instanceof Error && err.name === "NotAllowedError"
          ? "Microphone access was denied. Allow microphone access in your browser settings."
          : "Unable to access your microphone. Check your browser permissions."
      );
    }
  }

  function stopAndSendVoice() {
    const recorder = recorderRef.current;
    if (recorder?.state === "recording") {
      recorder.stop();
    }
  }

  function cancelVoiceRecording() {
    recordingCancelledRef.current = true;
    stopRecordingTimer();

    const recorder = recorderRef.current;

    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      stopActivity(selectedFriendId);
      releaseMicrophone();
      setRecording(false);
    }

    audioChunksRef.current = [];
    setRecordingSeconds(0);
  }

  const filteredFriends = friends.filter((friend) =>
    `${friend.fullName} ${friend.department} ${friend.matricNumber}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  function decodeVapidPublicKey(value: string) {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const padding = "=".repeat((4 - (normalized.length % 4)) % 4);
    const decoded = atob(normalized + padding);
    const key = Uint8Array.from(decoded, (character) => character.charCodeAt(0));

    if (key.length !== 65 || key[0] !== 4) {
      throw new Error("The browser received an invalid VAPID public key.");
    }

    return key;
  }

  async function registerPushSubscription() {
    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!publicKey) throw new Error("The VAPID public key is not configured.");
    if (!window.isSecureContext) throw new Error("Push notifications require HTTPS.");
    if (!("serviceWorker" in navigator)) throw new Error("Service workers are not supported by this browser.");
    if (!("PushManager" in window)) throw new Error("Push notifications are not supported by this browser.");

    let registration: ServiceWorkerRegistration;
    try {
      registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
    } catch {
      throw new Error("The BOUESTI CHAT service worker could not be registered.");
    }

    const existing = await registration.pushManager.getSubscription();
    let subscription: PushSubscription;

    try {
      subscription = existing ?? (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidPublicKey(publicKey),
      }));
    } catch {
      throw new Error("The browser could not create a push subscription.");
    }

    const response = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(subscription.toJSON()),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.message || "The server could not save the push subscription.");
    }

    return true;
  }

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/students" className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-600 text-xl font-black text-white">
              B
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight">
                BOUESTI CHAT
              </h1>
              <p className="text-xs text-slate-500">
                Your campus. Your people.
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2">
  <button
    type="button"
    onClick={async () => {
      if (!("Notification" in window)) {
        setError("Your browser does not support notifications.");
        return;
      }

      try {
        const permission = await Notification.requestPermission();

        if (permission === "granted") {
          const pushEnabled = await registerPushSubscription();
          setNotice(
            pushEnabled
              ? "Notifications enabled, including when BOUESTI CHAT is closed."
              : "Notifications enabled for this open browser tab."
          );
          setError("");
        } else {
          setNotice(
            "Notifications are not enabled. Allow them in your browser settings."
          );
        }
      } catch (error) {
        setError(
          error instanceof Error
            ? error.message
            : "Unable to enable browser notifications."
        );
      }
    }}
    className="rounded-xl border border-indigo-200 px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
  >
    🔔 Enable notifications
  </button>

  <Link
    href="/students"
    className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold transition hover:bg-slate-50"
  >
    ← Students
  </Link>
</div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl p-3 sm:p-6">
        <div className="mb-5">
          <h2 className="text-2xl font-black sm:text-3xl">Messages 💬</h2>
          <p className="mt-1 text-sm text-slate-500">
            Catch up with your friends on campus.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {notice && (
          <div className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {notice}
          </div>
        )}

        <div className="grid min-h-[70vh] overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm md:grid-cols-[320px_minmax(0,1fr)]">
          <aside
            className={`border-b border-slate-200 md:border-b-0 md:border-r ${
              selectedFriendId ? "hidden md:block" : "block"
            }`}
          >
            <div className="border-b border-slate-100 p-5">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-lg font-bold">Your friends</h3>
                <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
                  {friends.length}
                </span>
              </div>

              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search your friends..."
                aria-label="Search friends"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-2 md:max-h-[calc(70vh-110px)]">
              {loadingFriends ? (
                <p className="p-5 text-sm text-slate-500">
                  Loading your friends...
                </p>
              ) : filteredFriends.length === 0 ? (
                <div className="p-6 text-center">
                  <div className="mb-2 text-3xl">👋</div>
                  <p className="font-semibold">No friends found</p>
                  <p className="mt-1 text-sm text-slate-500">
                    Add friends from the students page to start chatting.
                  </p>
                  <Link
                    href="/students"
                    className="mt-4 inline-block rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                  >
                    Find students
                  </Link>
                </div>
              ) : (
                filteredFriends.map((friend) => (
                  <button
                    key={friend.id}
                    type="button"
                    onClick={() => {
                      setSelectedFriendId(friend.id);
                      setError("");
                    }}
                    className={`mb-1 flex w-full items-center gap-3 rounded-2xl p-3 text-left transition ${
                      selectedFriendId === friend.id
                        ? "bg-indigo-50 ring-1 ring-indigo-100"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="relative">
                      <Avatar
                        name={friend.fullName}
                        imageUrl={friend.profileImageUrl}
                        online={friend.isOnline}
                      />
                      {friend.unreadCount > 0 && (
                        <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
                          {friend.unreadCount > 99 ? "99+" : friend.unreadCount}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">
                        {friend.fullName}
                      </p>
                      <p className="mt-1 truncate text-xs text-slate-500">
                        {friend.department} · {friend.level}
                      </p>
                      <p
                        className={`mt-1 truncate text-[11px] font-medium ${
                          friend.isOnline ? "text-emerald-600" : "text-slate-400"
                        }`}
                      >
                        {formatLastSeen(friend.lastActiveAt, friend.isOnline)}
                      </p>
                    </div>

                    {selectedFriendId === friend.id && (
                      <span className="h-2 w-2 rounded-full bg-indigo-600" />
                    )}
                  </button>
                ))
              )}
            </div>
          </aside>

          <section
            className={`min-w-0 flex-col ${
              selectedFriendId ? "flex" : "hidden md:flex"
            }`}
          >
            {selectedFriend ? (
              <>
                <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-4 sm:px-6">
                  <button
                    type="button"
                    onClick={() => setSelectedFriendId("")}
                    className="rounded-lg px-2 py-2 text-slate-500 hover:bg-slate-100 md:hidden"
                    aria-label="Back to friends"
                  >
                    ←
                  </button>

                  <Avatar
                    name={selectedFriend.fullName}
                    imageUrl={selectedFriend.profileImageUrl}
                    size="large"
                    online={selectedFriend.isOnline}
                  />

                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-extrabold">
                      {selectedFriend.fullName}
                    </h3>
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {selectedFriend.department} · {selectedFriend.level}
                    </p>
                    <p
                      className={`mt-1 truncate text-xs font-medium ${
                        selectedFriend.isOnline ? "text-emerald-600" : "text-slate-400"
                      }`}
                    >
                      {formatLastSeen(
                        selectedFriend.lastActiveAt,
                        selectedFriend.isOnline
                      )}
                    </p>
                    {chatActivity && (
                      <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-indigo-600" aria-live="polite">
                        <span aria-hidden="true">
                          {chatActivity.type === "RECORDING"
                            ? "🎤"
                            : chatActivity.type === "IMAGE"
                              ? "🖼️"
                              : "✍️"}
                        </span>
                        <span>
                          {chatActivity.type === "RECORDING"
                            ? `${selectedFriend.fullName.split(" ")[0]} is recording a voice message`
                            : chatActivity.type === "IMAGE"
                              ? `${selectedFriend.fullName.split(" ")[0]} is sending an image`
                              : `${selectedFriend.fullName.split(" ")[0]} is typing`}
                          <span className="inline-flex w-4 overflow-hidden align-bottom">
                            <span className="animate-pulse">...</span>
                          </span>
                        </span>
                      </p>
                    )}
                  </div>

                  <span className="hidden rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 sm:inline-block">
                    Campus friend
                  </span>
                </div>

                <div className="flex flex-1 flex-col gap-4 overflow-y-auto bg-slate-50/70 p-4 sm:p-6">
                  <div className="mx-auto rounded-full bg-white px-4 py-2 text-xs font-medium text-slate-500 shadow-sm">
                    🔒 Your conversation with {selectedFriend.fullName}
                  </div>

                  {loadingMessages && messages.length === 0 ? (
                    <p className="py-10 text-center text-sm text-slate-500">
                      Loading conversation...
                    </p>
                  ) : messages.length === 0 ? (
                    <div className="my-auto py-12 text-center">
                      <Avatar
                        name={selectedFriend.fullName}
                        imageUrl={selectedFriend.profileImageUrl}
                        size="large"
                        online={selectedFriend.isOnline}
                      />
                      <h4 className="mt-4 text-lg font-bold">
                        Say hello to {selectedFriend.fullName.split(" ")[0]}!
                      </h4>
                      <p className="mt-2 text-sm text-slate-500">
                        Start the conversation. Your first message is waiting
                        to happen.
                      </p>
                    </div>
                  ) : (
                    messages.map((message, index) => {
                      const isMine = currentStudentId
                        ? message.senderId === currentStudentId
                        : message.senderId !== selectedFriendId;

                      const previousMessage = messages[index - 1];
                      const showDate =
                        !previousMessage ||
                        formatDate(previousMessage.createdAt) !==
                          formatDate(message.createdAt);

                      return (
                        <div key={message.id} id={`message-${message.id}`}>
                          {showDate && (
                            <div className="my-3 text-center">
                              <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-500">
                                {formatDate(message.createdAt)}
                              </span>
                            </div>
                          )}

                          <div
                            className={`group flex items-end gap-2 ${
                              isMine ? "justify-end" : "justify-start"
                            }`}
                          >
                            {!isMine && (
                              <Avatar
                                name={message.sender.fullName}
                                imageUrl={message.sender.profileImageUrl}
                                size="small"
                              />
                            )}

                            <div
                              className={`max-w-[82%] rounded-2xl px-4 py-3 shadow-sm sm:max-w-[70%] ${
                                isMine
                                  ? "rounded-br-md bg-indigo-600 text-white"
                                  : "rounded-bl-md border border-slate-100 bg-white text-slate-800"
                              }`}
                            >
                              {message.replyTo && (
                                <button
                                  type="button"
                                  onClick={() => document.getElementById(`message-${message.replyTo?.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                                  className={`mb-2 w-full rounded-lg border-l-4 px-3 py-2 text-left text-xs ${
                                    isMine
                                      ? "border-indigo-200 bg-indigo-500/60 text-indigo-50"
                                      : "border-indigo-400 bg-slate-50 text-slate-600"
                                  }`}
                                  title="Jump to original message"
                                >
                                  <span className="block font-bold">
                                    {message.replyTo.sender.fullName}
                                  </span>
                                  <span className="mt-0.5 block truncate">
                                    {messagePreview(message.replyTo)}
                                  </span>
                                </button>
                              )}
                              {message.type === "IMAGE" && message.mediaUrl ? (
                                <a
                                  href={`/api/media/${message.id}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  aria-label="Open shared image"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={`/api/media/${message.id}`}
                                    alt="Shared image"
                                    loading="lazy"
                                    className="max-h-80 w-full rounded-xl object-contain"
                                  />
                                </a>
                              ) : message.type === "VOICE" && message.mediaUrl ? (
                                <div className="min-w-48">
                                  <p className="mb-2 text-xs font-semibold">
                                    🎤 Voice note
                                  </p>
                                  <audio
                                    controls
                                    preload="metadata"
                                    src={`/api/media/${message.id}`}
                                    className="max-w-full"
                                  >
                                    Your browser cannot play this audio.
                                  </audio>
                                </div>
                              ) : (
                                <p className="whitespace-pre-wrap break-words text-sm leading-6">
                                  {message.content}
                                </p>
                              )}

                              <div
                                className={`mt-2 flex items-center justify-end gap-1.5 text-[10px] ${
                                  isMine ? "text-indigo-100" : "text-slate-400"
                                }`}
                              >
                                <span>{formatTime(message.createdAt)}</span>
                                {isMine && (
                                  <span
                                    title={message.readAt ? "Read" : "Sent"}
                                    aria-label={message.readAt ? "Read" : "Sent"}
                                  >
                                    {message.readAt ? "✓✓" : "✓"}
                                  </span>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setReplyingTo(message)}
                              className="rounded-full px-2 py-1 text-xs text-slate-400 opacity-70 transition hover:bg-white hover:text-indigo-600 sm:opacity-0 sm:group-hover:opacity-100"
                              aria-label={`Reply to message from ${message.sender.fullName}`}
                              title="Reply"
                            >
                              ↩
                            </button>
                          </div>
                          <div
                            className={`relative mt-1 flex max-w-[82%] flex-wrap items-center gap-1 sm:max-w-[70%] ${
                              isMine ? "ml-auto justify-end" : "ml-10 justify-start"
                            }`}
                          >
                            {(message.reactions ?? []).length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {Array.from(
                                  new Set((message.reactions ?? []).map((reaction) => reaction.emoji))
                                ).map((reactionEmoji) => {
                                  const reactions = (message.reactions ?? []).filter(
                                    (reaction) => reaction.emoji === reactionEmoji
                                  );
                                  const selected = reactions.some(
                                    (reaction) => reaction.studentId === currentStudentId
                                  );
                                  return (
                                    <button
                                      key={reactionEmoji}
                                      type="button"
                                      onClick={() => void toggleReaction(message.id, reactionEmoji)}
                                      disabled={reactingMessageId === message.id}
                                      className={`rounded-full border px-2 py-0.5 text-xs shadow-sm transition ${
                                        selected
                                          ? "border-indigo-300 bg-indigo-50 ring-1 ring-indigo-200"
                                          : "border-slate-200 bg-white hover:border-indigo-200"
                                      } disabled:opacity-60`}
                                      aria-label={`${reactionEmoji} reaction, ${reactions.length} selected`}
                                    >
                                      {reactionEmoji} {reactions.length}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => setOpenReactionMessageId((current) =>
                                current === message.id ? null : message.id
                              )}
                              disabled={reactingMessageId === message.id}
                              className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-500 shadow-sm hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-60"
                              aria-label="React to message"
                              title="React to message"
                            >
                              ☺+
                            </button>
                            {openReactionMessageId === message.id && (
                              <div className="absolute bottom-full z-10 mb-2 flex gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg">
                                {quickReactions.map((reactionEmoji) => (
                                  <button
                                    key={reactionEmoji}
                                    type="button"
                                    onClick={() => void toggleReaction(message.id, reactionEmoji)}
                                    className="rounded-xl p-1.5 text-lg transition hover:bg-indigo-50"
                                    aria-label={`React with ${reactionEmoji}`}
                                  >
                                    {reactionEmoji}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}

                  <div ref={bottomRef} />
                </div>

                {replyingTo && (
                  <div className="border-t border-slate-100 bg-indigo-50 px-4 py-3 sm:px-5">
                    <div className="flex items-center gap-3 rounded-xl border-l-4 border-indigo-500 bg-white px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-indigo-700">
                          Replying to {replyingTo.sender.fullName}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-600">
                          {messagePreview(replyingTo)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReplyingTo(null)}
                        className="rounded-lg px-2 py-1 text-lg leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        aria-label="Cancel reply"
                        title="Cancel reply"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                )}

                {imagePreview && (
                  <div className="border-t border-slate-100 bg-indigo-50 p-4">
                    <p className="mb-2 text-sm font-semibold text-slate-700">
                      Image preview
                    </p>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imagePreview}
                      alt="Image selected to send"
                      className="max-h-48 max-w-full rounded-xl object-contain"
                    />
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={cancelImage}
                        disabled={uploadingMedia}
                        className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void sendSelectedImage()}
                        disabled={uploadingMedia}
                        className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                      >
                        {uploadingMedia ? "Uploading..." : "Send image"}
                      </button>
                    </div>
                  </div>
                )}

                <form
                  onSubmit={sendMessage}
                  className="border-t border-slate-100 bg-white p-3 sm:p-5"
                >
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={onImageSelected}
                    className="hidden"
                    aria-label="Choose an image"
                  />

                  {recording && (
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                      <span className="font-semibold">
                        🔴 Recording: {Math.floor(recordingSeconds / 60)}:
                        {String(recordingSeconds % 60).padStart(2, "0")}
                        {" "} / 2:00
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={cancelVoiceRecording}
                          className="rounded-lg border border-red-200 bg-white px-3 py-2 font-semibold"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={stopAndSendVoice}
                          className="rounded-lg bg-red-600 px-3 py-2 font-bold text-white"
                        >
                          Stop & send
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-2 focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-50">
                    <button
                      type="button"
                      title="Send an image"
                      aria-label="Send an image"
                      onClick={() => imageInputRef.current?.click()}
                      disabled={uploadingMedia || recording}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-xl transition hover:bg-indigo-50 disabled:opacity-50"
                    >
                      🖼️
                    </button>

                    <button
                      type="button"
                      title="Record a voice note"
                      aria-label="Record a voice note"
                      onClick={() => void startVoiceRecording()}
                      disabled={uploadingMedia || recording}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-xl transition hover:bg-indigo-50 disabled:opacity-50"
                    >
                      🎤
                    </button>

                    <textarea
                      value={content}
                      onChange={(event) => handleContentChange(event.target.value)}
                      onKeyDown={(event) => {
                        if (
                          event.key === "Enter" &&
                          !event.shiftKey &&
                          !event.nativeEvent.isComposing
                        ) {
                          event.preventDefault();
                          event.currentTarget.form?.requestSubmit();
                        }
                      }}
                      placeholder="Write a message..."
                      aria-label="Write a message"
                      maxLength={2000}
                      rows={1}
                      className="max-h-32 min-h-11 flex-1 resize-y bg-transparent px-3 py-3 text-sm outline-none"
                    />

                    <button
                      type="submit"
                      disabled={!content.trim() || sending || recording}
                      className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 sm:px-5"
                    >
                      {sending ? "Sending..." : "Send ➤"}
                    </button>
                  </div>

                  <p className="mt-2 px-2 text-[11px] text-slate-400">
                    🖼️ Image · 🎤 Voice note · Enter to send · Shift + Enter
                    for a new line
                    {uploadingMedia ? " · Uploading media..." : ""}
                  </p>
                </form>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-3xl bg-indigo-50 text-4xl">
                  💬
                </div>
                <h3 className="text-xl font-extrabold">
                  Your conversations start here
                </h3>
                <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
                  Choose a friend to start chatting, or find more BOUESTI
                  students to connect with.
                </p>
                <Link
                  href="/students"
                  className="mt-5 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white hover:bg-indigo-700"
                >
                  Find students
                </Link>
              </div>
            )}
          </section>
        </div>

        <p className="mt-4 text-center text-xs text-slate-400">
          BOUESTI CHAT · Stay connected with your campus people.
        </p>
      </div>

      <MobileNav />
    </main>
  );
}
