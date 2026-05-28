'use client';

import React, { useState, useEffect, useRef } from 'react';
import { MessageSquare, Package, Plus, Menu, X, Send, Image, Film, Layout, Code, Wand2, Play, RefreshCw, GitCompare, Trash2, Pencil, Check, Clock, BarChart3, Network, PieChart, Shapes, GitFork, Settings, User, ChevronDown, Sparkles, Maximize2, Minimize2, Copy, Download, MoreHorizontal, FileCode2, Eye, ThumbsUp, ThumbsDown, RotateCw, Bot, Images, PanelLeft, PanelRight } from 'lucide-react';
import dynamic from 'next/dynamic';
import ReactMarkdown from 'react-markdown';
import { useChatStore } from '@/lib/store/chat-store';
import { formatDate } from '@/lib/utils';
import { SettingsModal } from '@/components/settings/SettingsModal';

const P5Canvas = dynamic(() => import('@/components/p5/P5Canvas'), { ssr: false });
const D3Canvas = dynamic(() => import('@/components/d3/D3Canvas'), { ssr: false });
const SVGCanvas = dynamic(() => import('@/components/svg/SVGCanvas'), { ssr: false });
const MermaidCanvas = dynamic(() => import('@/components/mermaid/MermaidCanvas'), { ssr: false });
const CodeDiff = dynamic(() => import('@/components/p5/CodeDiff'), { ssr: false });

// Types
type RendererType = 'p5' | 'd3' | 'svg' | 'mermaid';

interface Artifact {
  id: string;
  chatId: string;
  chatTitle: string;
  code: string;
  renderer: RendererType;
  createdAt: Date;
}

// Helper function to extract code and detect renderer from AI response
const extractCode = (content: string): { code: string; renderer: RendererType } | null => {
  const codeBlockRegex = /```(?:javascript|js)\n([\s\S]*?)```/;
  const match = content.match(codeBlockRegex);
  if (!match) return null;

  const code = match[1].trim();
  // Detect renderer from comment on first line
  if (code.startsWith('// renderer: d3')) {
    return { code, renderer: 'd3' };
  }
  if (code.startsWith('// renderer: svg')) {
    return { code, renderer: 'svg' };
  }
  if (code.startsWith('// renderer: mermaid')) {
    return { code, renderer: 'mermaid' };
  }
  return { code, renderer: 'p5' };
};

// Helper to load artifacts from localStorage
const loadArtifacts = (): Artifact[] => {
  if (typeof window === 'undefined') return [];
  try {
    const stored = localStorage.getItem('genesis-artifacts');
    if (stored) {
      const parsed = JSON.parse(stored);
      return parsed.map((a: any) => ({ ...a, createdAt: new Date(a.createdAt) }));
    }
  } catch {}
  return [];
};

const saveArtifacts = (artifacts: Artifact[]) => {
  if (typeof window === 'undefined') return;
  localStorage.setItem('genesis-artifacts', JSON.stringify(artifacts));
};

const GenesisApp = () => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [greeting, setGreeting] = useState('Welcome back');
  const [currentView, setCurrentView] = useState('home');
  const [messages, setMessages] = useState<{ type: string; content: string }[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [activeTab, setActiveTab] = useState('preview');
  const [p5Code, setP5Code] = useState<string>('');
  const [editableCode, setEditableCode] = useState<string>('');
  const [activeRenderer, setActiveRenderer] = useState<RendererType>('p5');
  const [isLoading, setIsLoading] = useState(false);
  const [showArtifact, setShowArtifact] = useState(false);
  const [isArtifactFullscreen, setIsArtifactFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [previousCode, setPreviousCode] = useState<string>('');
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [renamingChatId, setRenamingChatId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // States for version system
  const [codeVersions, setCodeVersions] = useState<{ code: string; renderer: RendererType; messageIndex: number; versionNumber: number }[]>([]);
  const [activeVersionNumber, setActiveVersionNumber] = useState<number | null>(null);
  const [isVersionDropdownOpen, setIsVersionDropdownOpen] = useState(false);

  // Helper to extract all versions from current messages
  const getVersionsFromMessages = (msgs: { type: string; content: string }[]) => {
    const list: { code: string; renderer: RendererType; messageIndex: number; versionNumber: number }[] = [];
    let versionCounter = 1;
    msgs.forEach((msg, idx) => {
      if (msg.type === 'ai') {
        const extracted = extractCode(msg.content);
        if (extracted) {
          list.push({
            code: extracted.code,
            renderer: extracted.renderer,
            messageIndex: idx,
            versionNumber: versionCounter++,
          });
        }
      }
    });
    return list;
  };

  useEffect(() => {
    const extractedVersions = getVersionsFromMessages(messages);
    setCodeVersions(extractedVersions);
    if (extractedVersions.length > 0) {
      setActiveVersionNumber(prev => {
        if (prev !== null && extractedVersions.some(v => v.versionNumber === prev)) {
          return prev;
        }
        return extractedVersions[extractedVersions.length - 1].versionNumber;
      });
    } else {
      setActiveVersionNumber(null);
    }
  }, [messages]);

  useEffect(() => {
    if (activeVersionNumber !== null && codeVersions.length > 0) {
      const activeVer = codeVersions.find(v => v.versionNumber === activeVersionNumber);
      if (activeVer) {
        setP5Code(activeVer.code);
        setEditableCode(activeVer.code);
        setActiveRenderer(activeVer.renderer);
        
        // Find previous version code
        const prevVer = codeVersions.find(v => v.versionNumber === activeVersionNumber - 1);
        setPreviousCode(prevVer ? prevVer.code : '');
      }
    }
  }, [activeVersionNumber, codeVersions]);

  // Zustand store
  const chatStore = useChatStore();

  // Set greeting based on time of day
  useEffect(() => {
    const hrs = new Date().getHours();
    if (hrs < 12) setGreeting('Good morning');
    else if (hrs < 17) setGreeting('Good afternoon');
    else setGreeting('Good evening');
  }, []);

  // Hydration guard + seed dummy data on first load
  useEffect(() => {
    setHydrated(true);
    setArtifacts(loadArtifacts());

    // Seed dummy chats if store is empty
    if (chatStore.chats.length === 0) {
      const dummyChats = [
        {
          title: 'Bouncing Ball Animation',
          userMsg: 'Create a bouncing ball animation',
          aiMsg: 'Here\'s a bouncing ball animation!\n\n```javascript\nlet x, y, xSpeed, ySpeed;\n\nfunction setup() {\n  createCanvas(400, 400);\n  x = 200; y = 200;\n  xSpeed = 3; ySpeed = 2;\n}\n\nfunction draw() {\n  background(30, 30, 50);\n  x += xSpeed; y += ySpeed;\n  if (x > width - 20 || x < 20) xSpeed *= -1;\n  if (y > height - 20 || y < 20) ySpeed *= -1;\n  fill(255, 100, 150);\n  noStroke();\n  ellipse(x, y, 40, 40);\n}\n```',
          code: 'let x, y, xSpeed, ySpeed;\n\nfunction setup() {\n  createCanvas(400, 400);\n  x = 200; y = 200;\n  xSpeed = 3; ySpeed = 2;\n}\n\nfunction draw() {\n  background(30, 30, 50);\n  x += xSpeed; y += ySpeed;\n  if (x > width - 20 || x < 20) xSpeed *= -1;\n  if (y > height - 20 || y < 20) ySpeed *= -1;\n  fill(255, 100, 150);\n  noStroke();\n  ellipse(x, y, 40, 40);\n}',
          ago: 2 * 60 * 60 * 1000,
        },
        {
          title: 'Particle System',
          userMsg: 'Create a particle system with colorful particles',
          aiMsg: 'Here\'s a particle system!\n\n```javascript\nlet particles = [];\n\nfunction setup() {\n  createCanvas(400, 400);\n}\n\nfunction draw() {\n  background(20, 20, 40, 25);\n  particles.push({x: mouseX, y: mouseY, vx: random(-2,2), vy: random(-2,2), life: 255, col: [random(255), random(255), random(255)]});\n  for (let i = particles.length - 1; i >= 0; i--) {\n    let p = particles[i];\n    p.x += p.vx; p.y += p.vy; p.life -= 3;\n    fill(p.col[0], p.col[1], p.col[2], p.life);\n    noStroke();\n    ellipse(p.x, p.y, 8);\n    if (p.life <= 0) particles.splice(i, 1);\n  }\n}\n```',
          code: 'let particles = [];\n\nfunction setup() {\n  createCanvas(400, 400);\n}\n\nfunction draw() {\n  background(20, 20, 40, 25);\n  particles.push({x: mouseX, y: mouseY, vx: random(-2,2), vy: random(-2,2), life: 255, col: [random(255), random(255), random(255)]});\n  for (let i = particles.length - 1; i >= 0; i--) {\n    let p = particles[i];\n    p.x += p.vx; p.y += p.vy; p.life -= 3;\n    fill(p.col[0], p.col[1], p.col[2], p.life);\n    noStroke();\n    ellipse(p.x, p.y, 8);\n    if (p.life <= 0) particles.splice(i, 1);\n  }\n}',
          ago: 24 * 60 * 60 * 1000,
        },
        {
          title: 'Fractal Tree',
          userMsg: 'Create a fractal tree',
          aiMsg: 'Here\'s a fractal tree!\n\n```javascript\nlet angle;\n\nfunction setup() {\n  createCanvas(400, 400);\n}\n\nfunction draw() {\n  background(30);\n  angle = map(mouseX, 0, width, 0, PI/3);\n  stroke(255);\n  translate(200, height);\n  branch(100);\n}\n\nfunction branch(len) {\n  strokeWeight(map(len, 0, 100, 1, 4));\n  stroke(map(len, 0, 100, 100, 255), 200, 100);\n  line(0, 0, 0, -len);\n  translate(0, -len);\n  if (len > 4) {\n    push(); rotate(angle); branch(len * 0.67); pop();\n    push(); rotate(-angle); branch(len * 0.67); pop();\n  }\n}\n```',
          code: 'let angle;\n\nfunction setup() {\n  createCanvas(400, 400);\n}\n\nfunction draw() {\n  background(30);\n  angle = map(mouseX, 0, width, 0, PI/3);\n  stroke(255);\n  translate(200, height);\n  branch(100);\n}\n\nfunction branch(len) {\n  strokeWeight(map(len, 0, 100, 1, 4));\n  stroke(map(len, 0, 100, 100, 255), 200, 100);\n  line(0, 0, 0, -len);\n  translate(0, -len);\n  if (len > 4) {\n    push(); rotate(angle); branch(len * 0.67); pop();\n    push(); rotate(-angle); branch(len * 0.67); pop();\n  }\n}',
          ago: 2 * 24 * 60 * 60 * 1000,
        },
        {
          title: 'Wave Pattern',
          userMsg: 'Create a wave pattern animation',
          aiMsg: 'Here\'s a wave pattern!\n\n```javascript\nfunction setup() {\n  createCanvas(400, 400);\n}\n\nfunction draw() {\n  background(10, 10, 30);\n  noFill();\n  for (let j = 0; j < 10; j++) {\n    stroke(100 + j * 15, 100, 255 - j * 20, 180);\n    strokeWeight(2);\n    beginShape();\n    for (let x = 0; x < width; x += 5) {\n      let y = 200 + sin(x * 0.02 + frameCount * 0.03 + j * 0.5) * (40 + j * 8);\n      vertex(x, y);\n    }\n    endShape();\n  }\n}\n```',
          code: 'function setup() {\n  createCanvas(400, 400);\n}\n\nfunction draw() {\n  background(10, 10, 30);\n  noFill();\n  for (let j = 0; j < 10; j++) {\n    stroke(100 + j * 15, 100, 255 - j * 20, 180);\n    strokeWeight(2);\n    beginShape();\n    for (let x = 0; x < width; x += 5) {\n      let y = 200 + sin(x * 0.02 + frameCount * 0.03 + j * 0.5) * (40 + j * 8);\n      vertex(x, y);\n    }\n    endShape();\n  }\n}',
          ago: 3 * 24 * 60 * 60 * 1000,
        },
        {
          title: 'Color Gradient',
          userMsg: 'Create a dynamic color gradient',
          aiMsg: 'Here\'s a color gradient!\n\n```javascript\nfunction setup() {\n  createCanvas(400, 400);\n  noStroke();\n}\n\nfunction draw() {\n  for (let y = 0; y < height; y++) {\n    let r = map(sin(y * 0.01 + frameCount * 0.02), -1, 1, 50, 255);\n    let g = map(cos(y * 0.015 + frameCount * 0.01), -1, 1, 50, 200);\n    let b = map(sin(y * 0.02 + frameCount * 0.03), -1, 1, 100, 255);\n    stroke(r, g, b);\n    line(0, y, width, y);\n  }\n}\n```',
          code: 'function setup() {\n  createCanvas(400, 400);\n  noStroke();\n}\n\nfunction draw() {\n  for (let y = 0; y < height; y++) {\n    let r = map(sin(y * 0.01 + frameCount * 0.02), -1, 1, 50, 255);\n    let g = map(cos(y * 0.015 + frameCount * 0.01), -1, 1, 50, 200);\n    let b = map(sin(y * 0.02 + frameCount * 0.03), -1, 1, 100, 255);\n    stroke(r, g, b);\n    line(0, y, width, y);\n  }\n}',
          ago: 7 * 24 * 60 * 60 * 1000,
        },
        {
          title: 'Monthly Sales Chart',
          userMsg: 'Create a bar chart showing monthly sales data using D3.js',
          aiMsg: 'Here\'s a bar chart with D3.js!\n\n```javascript\n// renderer: d3\nconst data = [\n  { month: \"Jan\", sales: 65 }, { month: \"Feb\", sales: 59 },\n  { month: \"Mar\", sales: 80 }, { month: \"Apr\", sales: 81 },\n  { month: \"May\", sales: 56 }, { month: \"Jun\", sales: 95 },\n];\nconst margin = { top: 40, right: 30, bottom: 50, left: 60 };\nconst width = window.innerWidth - margin.left - margin.right;\nconst height = window.innerHeight - margin.top - margin.bottom;\nconst svg = d3.select(\"#chart\").append(\"svg\").attr(\"width\", width + margin.left + margin.right).attr(\"height\", height + margin.top + margin.bottom).append(\"g\").attr(\"transform\", `translate(${margin.left},${margin.top})`);\nconst x = d3.scaleBand().domain(data.map(d => d.month)).range([0, width]).padding(0.3);\nconst y = d3.scaleLinear().domain([0, d3.max(data, d => d.sales)]).nice().range([height, 0]);\nsvg.append(\"g\").attr(\"transform\", `translate(0,${height})`).call(d3.axisBottom(x)).selectAll(\"text\").style(\"fill\", \"#ccc\");\nsvg.append(\"g\").call(d3.axisLeft(y)).selectAll(\"text\").style(\"fill\", \"#ccc\");\nconst color = d3.scaleOrdinal(d3.schemeTableau10);\nsvg.selectAll(\".bar\").data(data).enter().append(\"rect\").attr(\"x\", d => x(d.month)).attr(\"width\", x.bandwidth()).attr(\"y\", height).attr(\"height\", 0).attr(\"fill\", (d, i) => color(i)).attr(\"rx\", 4).transition().duration(800).delay((d, i) => i * 100).attr(\"y\", d => y(d.sales)).attr(\"height\", d => height - y(d.sales));\nsvg.append(\"text\").attr(\"x\", width / 2).attr(\"y\", -10).attr(\"text-anchor\", \"middle\").style(\"fill\", \"#eee\").style(\"font-size\", \"16px\").text(\"Monthly Sales 2025\");\n```',
          code: '// renderer: d3\nconst data = [\n  { month: "Jan", sales: 65 }, { month: "Feb", sales: 59 },\n  { month: "Mar", sales: 80 }, { month: "Apr", sales: 81 },\n  { month: "May", sales: 56 }, { month: "Jun", sales: 95 },\n];\nconst margin = { top: 40, right: 30, bottom: 50, left: 60 };\nconst width = window.innerWidth - margin.left - margin.right;\nconst height = window.innerHeight - margin.top - margin.bottom;\nconst svg = d3.select("#chart").append("svg").attr("width", width + margin.left + margin.right).attr("height", height + margin.top + margin.bottom).append("g").attr("transform", `translate(${margin.left},${margin.top})`);\nconst x = d3.scaleBand().domain(data.map(d => d.month)).range([0, width]).padding(0.3);\nconst y = d3.scaleLinear().domain([0, d3.max(data, d => d.sales)]).nice().range([height, 0]);\nsvg.append("g").attr("transform", `translate(0,${height})`).call(d3.axisBottom(x)).selectAll("text").style("fill", "#ccc");\nsvg.append("g").call(d3.axisLeft(y)).selectAll("text").style("fill", "#ccc");\nconst color = d3.scaleOrdinal(d3.schemeTableau10);\nsvg.selectAll(".bar").data(data).enter().append("rect").attr("x", d => x(d.month)).attr("width", x.bandwidth()).attr("y", height).attr("height", 0).attr("fill", (d, i) => color(i)).attr("rx", 4).transition().duration(800).delay((d, i) => i * 100).attr("y", d => y(d.sales)).attr("height", d => height - y(d.sales));\nsvg.append("text").attr("x", width / 2).attr("y", -10).attr("text-anchor", "middle").style("fill", "#eee").style("font-size", "16px").text("Monthly Sales 2025");',
          ago: 5 * 24 * 60 * 60 * 1000,
        },
      ];

      const dummyArtifacts: Artifact[] = [];

      dummyChats.forEach((dc) => {
        const chatId = chatStore.createChat(dc.title);
        chatStore.addMessage(chatId, { role: 'user', content: dc.userMsg, tokens: Math.ceil(dc.userMsg.length / 4) });
        chatStore.addMessage(chatId, { role: 'assistant', content: dc.aiMsg, tokens: Math.ceil(dc.aiMsg.length / 4) });

        // Detect renderer from code
        const renderer: RendererType = dc.code.startsWith('// renderer: d3') ? 'd3' : 
                                      dc.code.startsWith('// renderer: svg') ? 'svg' : 
                                      dc.code.startsWith('// renderer: mermaid') ? 'mermaid' : 'p5';

        dummyArtifacts.push({
          id: Date.now().toString() + chatId,
          chatId,
          chatTitle: dc.title,
          code: dc.code,
          renderer,
          createdAt: new Date(Date.now() - dc.ago),
        });
      });

      setArtifacts(dummyArtifacts);
      saveArtifacts(dummyArtifacts);
    }
  }, []);

  // Auto scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const creationTools = [
    // p5.js templates
    { name: 'Canvas', icon: Layout, prompt: 'Create a colorful animated canvas' },
    { name: 'Animation', icon: Film, prompt: 'Create a smooth animation' },
    { name: 'Art', icon: Image, prompt: 'Create generative art' },
    { name: 'Game', icon: Play, prompt: 'Create a simple interactive game' },
    { name: 'Pattern', icon: Code, prompt: 'Create a mesmerizing pattern' },
    // D3.js templates
    { name: 'Bar Chart', icon: BarChart3, prompt: 'Create an interactive bar chart with sample sales data using D3.js' },
    { name: 'Network', icon: Network, prompt: 'Create a force-directed network graph using D3.js' },
    { name: 'Pie Chart', icon: PieChart, prompt: 'Create an animated pie chart with sample data using D3.js' },
    // SVG templates
    { name: 'Logo', icon: Shapes, prompt: 'Create a modern, minimalist logo design using SVG' },
    { name: 'Diagram', icon: GitFork, prompt: 'Create a simple flowchart diagram using SVG' },
    { name: 'Flowchart', icon: Network, prompt: 'Create a professional flowchart using Mermaid.js showing a business process' },
    { name: 'Sequence', icon: Clock, prompt: 'Create a sequence diagram using Mermaid.js for a system interaction' },
  ];

  const addArtifact = (chatId: string, chatTitle: string, code: string, renderer: RendererType = 'p5') => {
    const newArtifact: Artifact = {
      id: Date.now().toString(),
      chatId,
      chatTitle,
      code,
      renderer,
      createdAt: new Date(),
    };
    
    setArtifacts(prevArtifacts => {
      const existingIndex = prevArtifacts.findIndex(a => a.chatId === chatId && a.renderer === renderer);
      let updated: Artifact[];
      if (existingIndex !== -1) {
        const updatedArtifact = {
          ...prevArtifacts[existingIndex],
          code,
          createdAt: new Date(),
        };
        updated = [updatedArtifact, ...prevArtifacts.filter((_, idx) => idx !== existingIndex)];
      } else {
        updated = [newArtifact, ...prevArtifacts];
      }
      saveArtifacts(updated);
      return updated;
    });
  };

  const handleSendMessage = async (customPrompt?: string) => {
    const messageToSend = customPrompt || inputMessage;
    if (!messageToSend.trim()) return;

    const userMessage = messageToSend;
    const newMessages = [...messages, { type: 'user', content: userMessage }];
    setMessages(newMessages);
    setInputMessage('');
    setIsLoading(true);
    setCurrentView('chat');
    setShowArtifact(false);

    // Create chat in store if this is a new conversation
    let chatId = activeChatId;
    if (!chatId) {
      const title = userMessage.length > 40 ? userMessage.substring(0, 40) + '...' : userMessage;
      chatId = chatStore.createChat(title);
      setActiveChatId(chatId);
    }

    // Save user message to store
    chatStore.addMessage(chatId, {
      role: 'user',
      content: userMessage,
      tokens: Math.ceil(userMessage.length / 4),
    });

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: newMessages.map(msg => ({
            role: msg.type === 'user' ? 'user' : 'assistant',
            content: msg.content,
          })),
          model: 'gemini-3-flash',
          currentCode: editableCode || '',
        }),
      });

      const data = await response.json();

      if (data.error) {
        const errContent = `Error: ${data.error}`;
        setMessages(prev => [...prev, { type: 'ai', content: errContent }]);
        chatStore.addMessage(chatId, { role: 'assistant', content: errContent, tokens: 10 });
      } else {
        const aiContent = data.message?.content || 'No response received';
        setMessages(prev => [...prev, { type: 'ai', content: aiContent }]);
        chatStore.addMessage(chatId, {
          role: 'assistant',
          content: aiContent,
          tokens: Math.ceil(aiContent.length / 4),
        });

        const extracted = extractCode(aiContent);
        if (extracted) {
          if (p5Code) setPreviousCode(p5Code);
          setP5Code(extracted.code);
          setEditableCode(extracted.code);
          setActiveRenderer(extracted.renderer);
          setActiveTab('preview');
          setShowArtifact(true);

          // Save as artifact
          const chat = chatStore.chats.find(c => c.id === chatId);
          addArtifact(chatId, chat?.title || 'Untitled', extracted.code, extracted.renderer);
        }
      }
    } catch {
      const errMsg = 'Failed to connect to AI service. Please try again.';
      setMessages(prev => [...prev, { type: 'ai', content: errMsg }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRunCode = () => {
    setP5Code(editableCode);
    setActiveTab('preview');
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(p5Code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadCode = () => {
    const element = document.createElement("a");
    const file = new Blob([p5Code], {type: 'text/plain'});
    element.href = URL.createObjectURL(file);
    let filename = "canvas.js";
    if (activeRenderer === 'svg') filename = "illustration.svg";
    else if (activeRenderer === 'mermaid') filename = "diagram.mmd";
    else if (activeRenderer === 'd3') filename = "visualization.js";
    element.download = filename;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  const handleCopyText = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  const renderAiMessage = (content: string, messageIndex: number) => {
    const codeRegex = /```(?:javascript|js|html|svg|mermaid|p5)?\n([\s\S]*?)```/g;
    const match = codeRegex.exec(content);
    
    if (match) {
      const textBefore = content.substring(0, match.index);
      const code = match[1];
      
      let type = 'canvas.js';
      let fileIcon = <FileCode2 size={13} className="text-[#60aaff]" />;
      let rType: RendererType = 'p5';
      if (code.includes('// renderer: d3')) {
        type = 'visualization.js';
        rType = 'd3';
      } else if (code.includes('// renderer: svg') || code.includes('<svg')) {
        type = 'illustration.svg';
        rType = 'svg';
      } else if (code.includes('// renderer: mermaid') || code.includes('graph ') || code.includes('flowchart ')) {
        type = 'diagram.mmd';
        rType = 'mermaid';
      }

      // Find version number for this messageIndex
      const verObj = codeVersions.find(v => v.messageIndex === messageIndex);
      const versionNum = verObj ? verObj.versionNumber : 1;

      return (
        <div className="flex flex-col gap-2.5">
          <style>{`
            .preview-in-chat button {
              display: none !important;
            }
          `}</style>
          {textBefore && (
            <div className="prose prose-sm dark:prose-invert max-w-none text-sm leading-relaxed text-left">
              <ReactMarkdown 
                components={{
                  p: ({node, ...props}) => <p className="mb-2 last:mb-0" {...props} />,
                  strong: ({node, ...props}) => <strong className="font-bold text-gray-900 dark:text-white" {...props} />,
                  em: ({node, ...props}) => <em className="italic" {...props} />,
                  ul: ({node, ...props}) => <ul className="list-disc pl-4 mb-2 space-y-1 text-left" {...props} />,
                  ol: ({node, ...props}) => <ol className="list-decimal pl-4 mb-2 space-y-1 text-left" {...props} />,
                  li: ({node, ...props}) => <li className="text-sm" {...props} />,
                  code: ({node, ...props}) => <code className="bg-gray-100 dark:bg-white/10 px-1 py-0.5 rounded text-xs font-mono" {...props} />
                }}
              >
                {textBefore}
              </ReactMarkdown>
            </div>
          )}
          
          <div 
            onClick={() => {
              setShowArtifact(true);
              if (verObj) {
                setActiveVersionNumber(verObj.versionNumber);
              } else {
                setP5Code(code);
                setEditableCode(code);
                setActiveRenderer(rType);
              }
              setActiveTab('preview');
            }}
            className="border border-gray-200 dark:border-white/10 rounded-xl bg-white dark:bg-[#090514]/45 overflow-hidden text-gray-200 max-w-full font-mono text-[12px] cursor-pointer hover:border-[#60aaff]/35 transition-all shadow-md group/card"
          >
            <div className="flex items-center justify-between px-3 py-2 bg-gray-50 dark:bg-black/40 border-b border-gray-200 dark:border-white/5 select-none">
              <div className="flex items-center gap-2">
                {fileIcon}
                <span className="font-semibold text-xs text-gray-700 dark:text-gray-300 group-hover/card:text-[#60aaff] transition-colors">{type}</span>
                <span className="text-[10px] bg-[#60aaff]/15 text-[#60aaff] px-1.5 py-0.5 rounded border border-[#60aaff]/30">v{versionNum}</span>
              </div>
              <Maximize2 size={12} className="text-gray-400 dark:text-gray-500 group-hover/card:text-gray-600 dark:group-hover/card:text-gray-300 transition-colors" />
            </div>
            
            {/* Visual Preview Container */}
            <div className="p-3 bg-white dark:bg-[#07030e]/30 rounded-b-xl overflow-hidden flex items-center justify-center min-h-[220px] max-h-[300px] relative select-none preview-in-chat">
              {rType === 'd3' && <D3Canvas code={code} width={380} height={200} />}
              {rType === 'svg' && <SVGCanvas code={code} width={380} height={200} />}
              {rType === 'mermaid' && <MermaidCanvas code={code} width={380} height={200} />}
              {rType === 'p5' && <P5Canvas code={code} width={380} height={200} />}
            </div>
          </div>
        </div>
      );
    }
    
    return (
      <div className="prose prose-sm dark:prose-invert max-w-none text-sm leading-relaxed text-left">
        <ReactMarkdown 
          components={{
            p: ({node, ...props}) => <p className="mb-2 last:mb-0" {...props} />,
            strong: ({node, ...props}) => <strong className="font-bold text-gray-900 dark:text-white" {...props} />,
            em: ({node, ...props}) => <em className="italic" {...props} />,
            ul: ({node, ...props}) => <ul className="list-disc pl-4 mb-2 space-y-1 text-left" {...props} />,
            ol: ({node, ...props}) => <ol className="list-decimal pl-4 mb-2 space-y-1 text-left" {...props} />,
            li: ({node, ...props}) => <li className="text-sm" {...props} />,
            code: ({node, ...props}) => <code className="bg-gray-100 dark:bg-white/10 px-1 py-0.5 rounded text-xs font-mono" {...props} />
          }}
        >
          {content}
        </ReactMarkdown>
      </div>
    );
  };

  const startNewChat = () => {
    setCurrentView('home');
    setActiveChatId(null);
    setMessages([]);
    setP5Code('');
    setEditableCode('');
    setPreviousCode('');
    setShowArtifact(false);
    setIsArtifactFullscreen(false);
    setCodeVersions([]);
    setActiveVersionNumber(null);
  };

  const selectChat = (chatId: string, shouldShowArtifact = false) => {
    const chat = chatStore.chats.find(c => c.id === chatId);
    if (!chat) return;

    setActiveChatId(chatId);
    setCurrentView('chat');

    // Rebuild messages from store
    const loadedMessages = chat.messages.map(msg => ({
      type: msg.role === 'user' ? 'user' : 'ai',
      content: msg.content,
    }));
    setMessages(loadedMessages);

    // Check if the chat conversation contains code
    let hasCode = false;
    for (const msg of chat.messages) {
      if (msg.role === 'assistant' && extractCode(msg.content)) {
        hasCode = true;
        break;
      }
    }

    setShowArtifact(hasCode ? shouldShowArtifact : false);
  };

  const deleteChat = (chatId: string) => {
    chatStore.deleteChat(chatId);
    // Remove related artifacts
    const updated = artifacts.filter(a => a.chatId !== chatId);
    setArtifacts(updated);
    saveArtifacts(updated);

    if (activeChatId === chatId) {
      startNewChat();
    }
  };

  const startRename = (chatId: string, currentTitle: string) => {
    setRenamingChatId(chatId);
    setRenameValue(currentTitle);
  };

  const confirmRename = () => {
    if (renamingChatId && renameValue.trim()) {
      chatStore.renameChat(renamingChatId, renameValue.trim());
      setRenamingChatId(null);
      setRenameValue('');
    }
  };

  const loadArtifactCode = (artifact: Artifact) => {
    selectChat(artifact.chatId, true);
    setActiveTab('preview');
  };

  const openGallery = () => {
    setCurrentView('gallery');
    setShowArtifact(false);
  };

  const deleteArtifact = (artifactId: string) => {
    const updated = artifacts.filter(a => a.id !== artifactId);
    setArtifacts(updated);
    saveArtifacts(updated);
  };

  const sortedChats = hydrated
    ? [...chatStore.chats].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    : [];

  return (
    <div className="flex h-screen bg-white dark:bg-[#000000] text-gray-900 dark:text-white relative overflow-hidden transition-colors duration-300">
      {/* Animated fluid gradient background for light mode (Tahoe) */}
      <div className="absolute inset-0 z-0 opacity-100 dark:opacity-0 transition-opacity duration-700 pointer-events-none theme-tahoe-light" />

      {/* Animated fluid gradient background for dark mode */}
      <div className="absolute inset-0 z-0 opacity-0 dark:opacity-100 transition-opacity duration-700 pointer-events-none theme-claude-gradient" />

      {/* Sidebar */}
      <div className={`${sidebarOpen ? 'w-64' : 'w-14'} transition-all duration-300 sidebar-panel overflow-hidden flex-shrink-0 flex flex-col z-20`}>
        {sidebarOpen ? (
          /* Expanded Sidebar */
          <div className="p-4 w-64 flex flex-col h-full animate-fade-in">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 flex items-center justify-center flex-shrink-0">
                  <svg className="w-full h-full" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <defs>
                      <linearGradient id="genesisGradSidebar" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#3b82f6" />
                        <stop offset="50%" stopColor="#60aaff" />
                        <stop offset="100%" stopColor="#8b5cf6" />
                      </linearGradient>
                    </defs>
                    <path 
                      d="M26 16C26 21.5228 21.5228 26 16 26C10.4772 26 6 21.5228 6 16C6 10.4772 10.4772 6 16 6C19.3431 6 22.2868 7.6393 24.1002 10.1584" 
                      stroke="url(#genesisGradSidebar)" 
                      strokeWidth="2.5" 
                      strokeLinecap="round" 
                    />
                    <path 
                      d="M16 16H25" 
                      stroke="url(#genesisGradSidebar)" 
                      strokeWidth="2.5" 
                      strokeLinecap="round" 
                    />
                    <path 
                      d="M16 11L17.5 14.5L21 16L17.5 17.5L16 21L14.5 17.5L11 16L14.5 14.5L16 11Z" 
                      fill="url(#genesisGradSidebar)" 
                    />
                  </svg>
                </div>
                <span className="font-semibold text-lg text-gray-900 dark:text-white">Genesis</span>
              </div>
              <button 
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-200 dark:hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
                title="Collapse sidebar"
              >
                <PanelLeft size={18} />
              </button>
            </div>

            {/* Navigation */}
            <div className="space-y-1 mb-4">
              <button
                onClick={startNewChat}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg bg-[#1a6adf] hover:bg-[#1a6adf]/90 dark:bg-white text-white dark:text-black dark:hover:bg-gray-100 transition-colors text-sm font-medium shadow-sm cursor-pointer"
              >
                <Plus size={18} />
                <span>New Creation</span>
              </button>
              
              <button
                onClick={() => selectChat(sortedChats[0]?.id || '')}
                disabled={sortedChats.length === 0}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[#3a6aaa] hover:text-[#0a1628] hover:bg-[#1a6adf]/14 dark:text-gray-300 dark:hover:text-white dark:hover:bg-white/5 transition-colors text-sm cursor-pointer"
              >
                <MessageSquare size={18} />
                <span>Chat History</span>
                {hydrated && sortedChats.length > 0 && (
                  <span className="ml-auto text-xs bg-gray-300/60 dark:bg-white/15 text-[#1a3a6b] dark:text-gray-300 px-1.5 py-0.5 rounded-full">{sortedChats.length}</span>
                )}
              </button>

              <button
                onClick={openGallery}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-colors text-sm cursor-pointer ${currentView === 'gallery' ? 'bg-[#1a6adf]/18 dark:bg-white/10 font-medium text-[#0a1628] dark:text-white shadow-sm' : 'text-[#3a6aaa] hover:text-[#0a1628] hover:bg-[#1a6adf]/14 dark:text-gray-300 dark:hover:text-white dark:hover:bg-white/5'}`}
              >
                <Images size={18} />
                <span>Gallery</span>
                {artifacts.length > 0 && (
                  <span className="ml-auto text-xs bg-gray-300/60 dark:bg-white/15 text-[#1a3a6b] dark:text-gray-300 px-1.5 py-0.5 rounded-full">{artifacts.length}</span>
                )}
              </button>
            </div>

            {/* Sidebar Content - Always show chat history */}
            <div className="border-t border-[#1e468c]/12 dark:border-white/10 pt-4 flex-1 overflow-hidden flex flex-col">
              <h3 className="text-xs font-semibold text-[#3a6aaa] dark:text-gray-500 mb-2 px-3 flex items-center gap-1">
                <Clock size={12} /> RECENT CREATIONS
              </h3>
              <div className="space-y-1 overflow-y-auto flex-1 pr-1">
                {!hydrated ? (
                  <div className="text-sm text-[#3a6aaa] dark:text-gray-400 px-3 py-2">Loading...</div>
                ) : sortedChats.length === 0 ? (
                  <div className="text-sm text-[#3a6aaa] dark:text-gray-400 px-3 py-6 text-center">
                     <MessageSquare size={20} className="mx-auto mb-2 opacity-30" />
                    <p>No chats yet</p>
                    <p className="text-xs mt-1">Start a new creation!</p>
                  </div>
                ) : (
                  sortedChats.map(chat => (
                    <div
                       key={chat.id}
                       className={`group flex items-center gap-1 px-2 py-2 rounded-lg transition-colors cursor-pointer ${activeChatId === chat.id && currentView === 'chat' ? 'bg-[#1a6adf]/18 dark:bg-white/10 text-[#0a1628] dark:text-white shadow-sm' : 'text-[#3a6aaa] hover:text-[#0a1628] hover:bg-[#1a6adf]/14 dark:text-gray-400 dark:hover:bg-white/5'}`}
                    >
                      {renamingChatId === chat.id ? (
                        <div className="flex-1 flex items-center gap-1">
                          <input
                            type="text"
                            value={renameValue}
                            onChange={e => setRenameValue(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && confirmRename()}
                            className="flex-1 text-xs px-2 py-1 bg-white dark:bg-[#1a1525] border border-gray-300 dark:border-white/10 rounded text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#60aaff]"
                            autoFocus
                          />
                          <button onClick={confirmRename} className="p-1 hover:bg-gray-300 dark:hover:bg-white/10 rounded">
                            <Check size={12} />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex-1 min-w-0" onClick={() => selectChat(chat.id)}>
                            <div className="text-sm font-medium truncate">{chat.title}</div>
                            <div className="text-xs text-gray-500 dark:text-gray-500">
                              {formatDate(chat.updatedAt)} · {chat.messages.length} msgs
                            </div>
                          </div>
                          <div className="hidden group-hover:flex items-center gap-0.5 flex-shrink-0">
                            <button
                              onClick={(e) => { e.stopPropagation(); startRename(chat.id, chat.title); }}
                              className="p-1 hover:bg-gray-300 dark:hover:bg-white/10 rounded text-gray-500 dark:text-gray-400"
                              title="Rename"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); deleteChat(chat.id); }}
                              className="p-1 hover:bg-red-100 dark:hover:bg-red-950/30 rounded text-gray-500 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400"
                              title="Delete"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
            
            {/* Footer with settings */}
            <div className="border-t border-gray-200 dark:border-white/10 pt-3 flex items-center justify-between">
              <button 
                onClick={() => setIsSettingsOpen(true)}
                className="flex items-center gap-2 p-1.5 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 transition-all text-sm font-medium cursor-pointer"
              >
                <Settings size={18} />
                <span>Settings</span>
              </button>
              <div className="w-7 h-7 rounded-full bg-[#60aaff]/20 border border-[#60aaff]/40 flex items-center justify-center text-xs font-semibold text-[#60aaff]">
                C
              </div>
            </div>
          </div>
        ) : (
          /* Collapsed Icon-Only Sidebar (Width 56px) */
          <div className="p-3 w-14 flex flex-col items-center h-full gap-4 animate-fade-in z-20">
            {/* Panel toggle */}
            <button 
              onClick={() => setSidebarOpen(true)}
              className="group w-9 h-9 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-[#60aaff]/15 transition-all cursor-pointer relative"
              title="Expand sidebar"
            >
              <PanelLeft size={18} className="hidden group-hover:block animate-fade-in" />
              <div className="w-5.5 h-5.5 flex items-center justify-center block group-hover:hidden animate-fade-in">
                <svg className="w-full h-full" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <defs>
                    <linearGradient id="genesisGradSidebarCollapsed" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#3b82f6" />
                      <stop offset="50%" stopColor="#60aaff" />
                      <stop offset="100%" stopColor="#8b5cf6" />
                    </linearGradient>
                  </defs>
                  <path 
                    d="M26 16C26 21.5228 21.5228 26 16 26C10.4772 26 6 21.5228 6 16C6 10.4772 10.4772 6 16 6C19.3431 6 22.2868 7.6393 24.1002 10.1584" 
                    stroke="url(#genesisGradSidebarCollapsed)" 
                    strokeWidth="2.5" 
                    strokeLinecap="round" 
                  />
                  <path 
                    d="M16 16H25" 
                    stroke="url(#genesisGradSidebarCollapsed)" 
                    strokeWidth="2.5" 
                    strokeLinecap="round" 
                  />
                  <path 
                    d="M16 11L17.5 14.5L21 16L17.5 17.5L16 21L14.5 17.5L11 16L14.5 14.5L16 11Z" 
                    fill="url(#genesisGradSidebarCollapsed)" 
                  />
                </svg>
              </div>
            </button>
            
            {/* New chat */}
            <button 
              onClick={startNewChat}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-[#3a6aaa] hover:text-[#0a1628] hover:bg-[#1a6adf]/14 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10 transition-all cursor-pointer"
              title="New Creation"
            >
              <Plus size={18} />
            </button>

            {/* Chat History Icon */}
            <button 
              onClick={() => setSidebarOpen(true)}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-[#3a6aaa] hover:text-[#0a1628] hover:bg-[#1a6adf]/14 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10 transition-all cursor-pointer relative"
              title="Chat History"
            >
              <MessageSquare size={18} />
              {hydrated && sortedChats.length > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 bg-[#1a6adf] dark:bg-[#60aaff] rounded-full" />
              )}
            </button>

            {/* Gallery */}
            <button 
              onClick={openGallery}
              className={`w-9 h-9 rounded-lg flex items-center justify-center transition-all cursor-pointer ${currentView === 'gallery' ? 'bg-[#1a6adf]/18 text-[#0a1628] border border-[#1a6adf]/30 dark:bg-[#60aaff]/15 dark:text-[#60aaff] dark:border-[#60aaff]/20' : 'text-[#3a6aaa] hover:text-[#0a1628] hover:bg-[#1a6adf]/14 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10'}`}
              title="Gallery"
            >
              <Images size={18} />
            </button>

            <div className="flex-1" />

            {/* Settings */}
            <button 
              onClick={() => setIsSettingsOpen(true)}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-[#3a6aaa] hover:text-[#0a1628] hover:bg-[#1a6adf]/14 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10 transition-all cursor-pointer"
              title="Settings"
            >
              <Settings size={18} />
            </button>

            {/* Avatar */}
            <div className="w-7 h-7 rounded-full bg-[#1a6adf]/20 border border-[#1a6adf]/40 dark:bg-[#60aaff]/20 dark:border-[#60aaff]/40 flex items-center justify-center text-xs font-semibold text-[#1a6adf] dark:text-[#60aaff] cursor-pointer" title="Account">
              C
            </div>
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 z-10 relative bg-transparent">
        {/* Content Area */}
        <div className="flex-1 overflow-hidden flex bg-transparent relative">
          {/* Floating Toggle Button to Open Sidescreen */}
          {!showArtifact && p5Code && (
            <button 
              onClick={() => setShowArtifact(true)}
              className="absolute right-4 top-4 z-20 p-2 bg-[#fffaf0]/80 dark:bg-[#0f0a1e]/85 border border-[#1e468c]/12 dark:border-white/10 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10 text-gray-500 hover:text-gray-900 dark:hover:text-white transition-all cursor-pointer shadow-md backdrop-blur-md"
              title="Open Preview Panel"
            >
              <PanelRight size={17} />
            </button>
          )}

          {/* Chat Area */}
          <div className={`flex-1 flex flex-col min-w-0 ${showArtifact && !isArtifactFullscreen ? 'w-1/2' : showArtifact && isArtifactFullscreen ? 'hidden' : 'w-full'} bg-transparent`}>
            {/* Header */}
            <div className="border-b border-[#1e468c]/12 dark:border-white/10 p-4 flex items-center justify-between flex-shrink-0 bg-[#fffaf0]/28 dark:bg-transparent backdrop-blur-md dark:backdrop-blur-none">
              <div className="flex items-center gap-3">
                {/* Show current chat title instead of toggle button */}
                {activeChatId && currentView === 'chat' ? (
                  <span className="text-sm font-semibold text-gray-800 dark:text-gray-200 max-w-[180px] sm:max-w-[280px] truncate select-none">
                    {chatStore.chats.find(c => c.id === activeChatId)?.title || 'New Creation'}
                  </span>
                ) : (
                  !sidebarOpen && (
                    <span className="text-lg font-semibold text-slate-800 dark:text-white select-none">
                      Genesis
                    </span>
                  )
                )}
                <div className="flex items-center gap-1.5 plan-badge-custom rounded-full px-3.5 py-1 text-xs font-medium select-none">
                  <span>Free Plan</span>
                  <span className="opacity-60">·</span>
                  <button 
                    onClick={() => setIsSettingsOpen(true)}
                    className="text-[#1a5acc] dark:text-[#b8d4ff] hover:text-[#0a1628] dark:hover:text-white hover:underline transition-all font-semibold cursor-pointer"
                  >
                    Upgrade
                  </button>
                </div>
              </div>
            </div>
            {currentView === 'home' ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 gap-6 max-w-3xl mx-auto w-full">
                <div className="flex items-center gap-3.5 animate-fade-in mb-2">
                  <div className="w-[38px] h-[38px] flex-shrink-0">
                    <svg className="w-full h-full" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <defs>
                        <linearGradient id="genesisGradHome" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#3b82f6" />
                          <stop offset="50%" stopColor="#60aaff" />
                          <stop offset="100%" stopColor="#8b5cf6" />
                        </linearGradient>
                      </defs>
                      <path 
                        d="M26 16C26 21.5228 21.5228 26 16 26C10.4772 26 6 21.5228 6 16C6 10.4772 10.4772 6 16 6C19.3431 6 22.2868 7.6393 24.1002 10.1584" 
                        stroke="url(#genesisGradHome)" 
                        strokeWidth="2.5" 
                        strokeLinecap="round" 
                      />
                      <path 
                        d="M16 16H25" 
                        stroke="url(#genesisGradHome)" 
                        strokeWidth="2.5" 
                        strokeLinecap="round" 
                      />
                      <path 
                        d="M16 11L17.5 14.5L21 16L17.5 17.5L16 21L14.5 17.5L11 16L14.5 14.5L16 11Z" 
                        fill="url(#genesisGradHome)" 
                      />
                    </svg>
                  </div>
                  <h1 className="font-serif text-[40px] font-normal tracking-tight text-gray-900 dark:text-white leading-tight">
                    {greeting}, Creator
                  </h1>
                </div>
                
                <p className="text-gray-500 dark:text-[#b8d4ff]/80 text-center max-w-md text-sm leading-relaxed mb-2">
                  Create stunning visual content with AI. Describe what you want, and watch it come to life in real-time.
                </p>

                {/* Rich Input Card */}
                <div className="w-full max-w-[660px] animate-slide-up mb-4">
                  <div className="glass-panel rounded-2xl p-4 flex flex-col focus-within:border-[#1a6adf]/45 focus-within:shadow-[0_0_0_3px_rgba(26,106,223,0.10)] dark:focus-within:border-white/20 dark:focus-within:shadow-none transition-all duration-200 shadow-sm hover:shadow-md dark:shadow-black/20">
                    <textarea
                      value={inputMessage}
                      onChange={(e) => setInputMessage(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage();
                        }
                      }}
                      placeholder="How can I help you today?"
                      className="w-full bg-transparent border-0 outline-none resize-none min-h-[36px] max-h-[150px] text-[15px] leading-relaxed text-[#0a1628] dark:text-white placeholder-[#5580bb] dark:placeholder-gray-500"
                      rows={1}
                    />
                    <div className="flex items-center justify-between mt-3 pt-2 border-t border-[#1e468c]/12 dark:border-white/5">
                      <div className="flex items-center gap-1.5">
                        <button 
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                          title="Attach Template"
                        >
                          <Plus size={16} />
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <button className="flex items-center gap-1 bg-transparent hover:bg-[#1a6adf]/10 dark:hover:bg-white/10 rounded-lg py-1 px-2.5 text-xs text-gray-500 dark:text-gray-400 hover:text-[#0a1628] dark:hover:text-white transition-colors cursor-pointer font-medium">
                          <span>Gemini 3 Flash</span>
                          <ChevronDown size={12} className="stroke-[2]" />
                        </button>
                        <span className="w-[1px] h-4 bg-[#1e468c]/12 dark:bg-white/10 mx-1" />
                        <button
                          onClick={() => handleSendMessage()}
                          className="p-1.5 bg-[#1a6adf] hover:bg-[#1a6adf]/90 dark:bg-white text-white dark:text-black dark:hover:bg-gray-100 rounded-lg shadow-sm transition-colors cursor-pointer"
                        >
                          <Send size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Templates Pills Layout */}
                <div className="w-full flex justify-center mt-1">
                  <div className="flex gap-2 flex-wrap justify-center max-w-2xl px-4">
                    {creationTools.map((tool, index) => {
                      const Icon = tool.icon;
                      return (
                        <button
                          key={index}
                          onClick={() => handleSendMessage(tool.prompt)}
                          className="flex items-center gap-1.5 suggestion-pill rounded-full px-3 py-1 text-xs font-medium transition-all duration-150 active:scale-95 shadow-sm hover:-translate-y-0.5 cursor-pointer"
                        >
                          <Icon size={13} className="stroke-[1.8] flex-shrink-0" />
                          <span>{tool.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : currentView === 'gallery' ? (
              /* Gallery View */
              <div className="flex-1 overflow-y-auto p-8">
                <div className="max-w-5xl mx-auto">
                  <div className="flex items-center justify-between mb-8">
                    <div>
                      <h1 className="text-3xl font-bold flex items-center gap-3">
                        <Images size={28} />
                        Gallery
                      </h1>
                      <p className="text-gray-500 mt-1">{artifacts.length} creation{artifacts.length !== 1 ? 's' : ''} saved</p>
                    </div>
                  </div>

                  {artifacts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20">
                      <Images size={64} className="text-gray-300 mb-4" />
                      <h2 className="text-xl font-semibold text-gray-400 mb-2">No creations yet</h2>
                      <p className="text-gray-400">Start creating with AI and your p5.js / D3.js / SVG creations will appear here</p>
                      <button onClick={startNewChat} className="mt-6 px-6 py-3 bg-black text-white rounded-xl hover:bg-gray-800 transition-colors flex items-center gap-2">
                        <Plus size={18} /> New Creation
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {artifacts.map(artifact => (
                        <div
                          key={artifact.id}
                          className="group glass-panel glass-panel-hover rounded-2xl overflow-hidden cursor-pointer flex flex-col"
                          onClick={() => loadArtifactCode(artifact)}
                        >
                          {/* Live Preview */}
                          <div className="aspect-square bg-gray-900 relative overflow-hidden">
                            {(artifact.renderer || 'p5') === 'd3'
                              ? <D3Canvas code={artifact.code} width={300} height={300} />
                              : (artifact.renderer || 'p5') === 'svg'
                              ? <SVGCanvas code={artifact.code} width={300} height={300} />
                              : (artifact.renderer || 'p5') === 'mermaid'
                              ? <MermaidCanvas code={artifact.code} width={300} height={300} />
                              : <P5Canvas code={artifact.code} width={300} height={300} />
                            }
                            {/* Hover overlay */}
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-all duration-200 flex items-center justify-center">
                              <div className="opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex gap-2">
                                <button
                                  onClick={(e) => { e.stopPropagation(); loadArtifactCode(artifact); }}
                                  className="px-4 py-2 bg-white text-black rounded-lg text-sm font-medium hover:bg-gray-100 flex items-center gap-1"
                                >
                                  <Play size={14} /> Open
                                </button>
                                <button
                                  onClick={(e) => { e.stopPropagation(); deleteArtifact(artifact.id); }}
                                  className="px-3 py-2 bg-red-500 text-white rounded-lg text-sm hover:bg-red-600"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </div>
                          </div>
                          {/* Card info */}
                          <div className="p-4 bg-transparent border-t border-[#1e468c]/10 dark:border-white/5 flex flex-col gap-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="font-semibold text-sm truncate flex-1 text-gray-800 dark:text-gray-200">{artifact.chatTitle}</h3>
                              <span className={`text-[10px] px-2 py-0.5 rounded font-medium select-none ${(artifact.renderer || 'p5') === 'd3' ? 'bg-orange-100 text-orange-700 dark:bg-orange-500/10 dark:text-orange-400' : (artifact.renderer || 'p5') === 'svg' ? 'bg-teal-100 text-teal-700 dark:bg-teal-500/10 dark:text-teal-400' : (artifact.renderer || 'p5') === 'mermaid' ? 'bg-blue-100 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400' : 'bg-purple-100 text-purple-700 dark:bg-purple-500/10 dark:text-purple-400'}`}>
                                {(artifact.renderer || 'p5') === 'd3' ? 'D3.js' : (artifact.renderer || 'p5') === 'svg' ? 'SVG' : (artifact.renderer || 'p5') === 'mermaid' ? 'Mermaid' : 'p5.js'}
                              </span>
                            </div>
                            <p className="text-xs text-gray-400 dark:text-gray-500">{formatDate(artifact.createdAt)}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto p-6">
                  {messages.length === 0 ? (
                    <div className="flex items-center justify-center h-full">
                      <div className="text-center">
                        <h2 className="text-2xl font-bold mb-2">Start creating</h2>
                        <p className="text-gray-600">Describe what you want to visualize</p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-5 max-w-3xl mx-auto">
                      {messages.map((msg, index) => {
                        const isUser = msg.type === 'user';
                        return (
                          <div
                            key={index}
                            className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'} animate-fade-in`}
                          >
                            {!isUser && (
                              <div className="w-7 h-7 rounded-full bg-[#1a6adf]/15 border border-[#1a6adf]/30 dark:bg-[#60aaff]/15 dark:border-[#60aaff]/30 flex items-center justify-center text-[#1a6adf] dark:text-[#60aaff] flex-shrink-0 mt-1 select-none">
                                <Bot size={14} className="stroke-[1.8]" />
                              </div>
                            )}
                            <div className="flex flex-col gap-1.5 max-w-[80%] group">
                              <div
                                className={`p-4 rounded-xl shadow-sm border ${isUser
                                  ? 'bg-[#1a6adf] dark:bg-[#60aaff]/10 border-transparent dark:border-[#60aaff]/20 text-white dark:text-[#b8d4ff]'
                                  : 'glass-panel text-[#0a1628] dark:text-gray-100'
                                  }`}
                              >
                                {isUser ? (
                                  <div className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</div>
                                ) : (
                                  renderAiMessage(msg.content, index)
                                )}
                              </div>
                              
                              {/* Message Actions */}
                              {!isUser && (
                                <div className="flex items-center gap-2.5 px-1 mt-1 text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity duration-150 select-none">
                                  <button 
                                    className="hover:text-gray-900 dark:hover:text-white transition-colors cursor-pointer"
                                    title="Like message"
                                  >
                                    <ThumbsUp size={12} />
                                  </button>
                                  <button 
                                    className="hover:text-gray-900 dark:hover:text-white transition-colors cursor-pointer"
                                    title="Dislike message"
                                  >
                                    <ThumbsDown size={12} />
                                  </button>
                                  <button 
                                    onClick={() => handleCopyText(msg.content)}
                                    className="hover:text-gray-900 dark:hover:text-white transition-colors cursor-pointer"
                                    title="Copy message"
                                  >
                                    <Copy size={12} />
                                  </button>
                                  <button 
                                    onClick={() => handleSendMessage(messages[index - 1]?.content)}
                                    className="hover:text-gray-900 dark:hover:text-white transition-colors cursor-pointer"
                                    title="Retry generation"
                                  >
                                    <RotateCw size={12} />
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {isLoading && (
                        <div className="flex justify-start">
                          <div className="bg-gray-100 p-4 rounded-xl">
                            <div className="flex items-center gap-2">
                              <div className="w-2 h-2 bg-gray-600 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                              <div className="w-2 h-2 bg-gray-600 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                              <div className="w-2 h-2 bg-gray-600 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                              <span className="ml-2 text-gray-600">Creating...</span>
                            </div>
                          </div>
                        </div>
                      )}
                      <div ref={messagesEndRef} />
                    </div>
                  )}
                </div>

                <div className="border-t border-[#1e468c]/12 dark:border-white/10 p-4 flex-shrink-0 bg-transparent">
                  <div className="max-w-3xl mx-auto">
                    <div className="glass-panel rounded-2xl p-4 flex flex-col focus-within:border-[#1a6adf]/45 focus-within:shadow-[0_0_0_3px_rgba(26,106,223,0.10)] dark:focus-within:border-white/20 dark:focus-within:shadow-none transition-all duration-200 shadow-sm">
                      <textarea
                        value={inputMessage}
                        onChange={(e) => setInputMessage(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            if (!isLoading) handleSendMessage();
                          }
                        }}
                        disabled={isLoading}
                        placeholder="How can I help you today?"
                        className="w-full bg-transparent border-0 outline-none resize-none min-h-[36px] max-h-[150px] text-[15px] leading-relaxed text-[#0a1628] dark:text-white placeholder-[#5580bb] dark:placeholder-gray-500 disabled:opacity-50"
                        rows={1}
                      />
                      <div className="flex items-center justify-between mt-3 pt-2 border-t border-[#1e468c]/12 dark:border-white/5">
                        <div className="flex items-center gap-1.5">
                          <button 
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 transition-colors disabled:opacity-50 cursor-pointer"
                            title="Attach template"
                            disabled={isLoading}
                          >
                            <Plus size={16} />
                          </button>
                        </div>
                        <div className="flex items-center gap-2">
                          <button className="flex items-center gap-1 bg-transparent hover:bg-[#1a6adf]/10 dark:hover:bg-white/10 rounded-lg py-1 px-2.5 text-xs text-gray-500 dark:text-gray-400 hover:text-[#0a1628] dark:hover:text-white transition-colors cursor-pointer font-medium disabled:opacity-50" disabled={isLoading}>
                            <span>Gemini 3 Flash</span>
                            <ChevronDown size={12} className="stroke-[2]" />
                          </button>
                          <span className="w-[1px] h-4 bg-[#1e468c]/12 dark:bg-white/10 mx-1" />
                          <button
                            onClick={() => handleSendMessage()}
                            disabled={isLoading}
                            className="p-1.5 bg-[#1a6adf] hover:bg-[#1a6adf]/90 dark:bg-white text-white dark:text-black dark:hover:bg-gray-100 rounded-lg shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Send size={15} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Artifact Preview Panel */}
          {showArtifact && (
            <div className={`${isArtifactFullscreen ? 'w-full' : 'w-1/2'} flex flex-col transition-all duration-300 z-10 preview-panel-container`}>
              {/* Premium Claude-style Toolbar */}
              <div className="flex flex-col bg-transparent backdrop-blur-md">
                {/* Row 1: Header */}
                <div className="border-b border-[#1e468c]/10 dark:border-white/10 p-4 flex items-center justify-between flex-shrink-0 bg-transparent select-none">
                  {/* Left: Active File Tab */}
                  <div className="flex items-center gap-2 px-3 py-1 rounded-md text-xs font-medium backdrop-blur-md preview-panel-filetab">
                    <FileCode2 size={13} className="text-gray-500 dark:text-[#7aaae8]" />
                    <span>
                      {activeRenderer === 'svg' ? 'illustration.svg' : 
                       activeRenderer === 'mermaid' ? 'diagram.mmd' : 
                       activeRenderer === 'd3' ? 'visualization.js' : 'canvas.js'}
                    </span>
                  </div>

                  {/* Right: Window Controls */}
                  <div className="flex items-center gap-1.5">
                    <button className="p-1.5 rounded-md transition-all cursor-pointer preview-panel-action">
                      <MoreHorizontal size={15} />
                    </button>
                    <button 
                      onClick={() => setIsArtifactFullscreen(!isArtifactFullscreen)}
                      className="p-1.5 rounded-md transition-all cursor-pointer preview-panel-action"
                      title={isArtifactFullscreen ? "Exit Fullscreen" : "Fullscreen"}
                    >
                      {isArtifactFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                    </button>
                    <button 
                      onClick={() => setShowArtifact(false)}
                      className="p-1.5 rounded-md transition-all cursor-pointer preview-panel-action"
                      title="Close preview"
                    >
                      <PanelRight size={15} />
                    </button>
                  </div>
                </div>

                {/* Row 2: Tabs, stats, version history, copy/download */}
                <div className="flex items-center justify-between px-4 py-2 flex-wrap gap-2 border-b border-[#1e468c]/10 dark:border-white/10 bg-transparent select-none">
                  {/* Left: Eye/Code/Diff Segmented controls & stats */}
                  <div className="flex items-center gap-3">
                    <div className="flex p-0.5 bg-[#1a6adf]/8 dark:bg-white/5 border border-[#1e468c]/10 dark:border-white/10 rounded-lg backdrop-blur-md">
                      <button
                        onClick={() => setActiveTab('preview')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer preview-panel-tab ${activeTab === 'preview' ? 'active' : ''}`}
                      >
                        <Eye size={13} />
                        <span>Preview</span>
                      </button>
                      <button
                        onClick={() => setActiveTab('code')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer preview-panel-tab ${activeTab === 'code' ? 'active' : ''}`}
                      >
                        <Code size={13} />
                        <span>Code</span>
                      </button>
                      <button
                        onClick={() => setActiveTab('diff')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all cursor-pointer preview-panel-tab ${activeTab === 'diff' ? 'active' : ''}`}
                      >
                        <GitCompare size={13} />
                        <span>Diff</span>
                      </button>
                    </div>

                    {/* Version history dropdown & file details */}
                    <div className="flex items-center gap-2 text-xs preview-panel-meta relative">
                      <div 
                        onClick={() => setIsVersionDropdownOpen(!isVersionDropdownOpen)}
                        className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-[#1e468c]/15 dark:border-white/15 cursor-pointer select-none preview-panel-dropdown bg-white dark:bg-black hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
                      >
                        <span className="font-semibold">v{activeVersionNumber || 1}</span>
                        <ChevronDown size={10} className={`transition-transform duration-200 ${isVersionDropdownOpen ? 'rotate-180' : ''}`} />
                      </div>

                      {isVersionDropdownOpen && codeVersions.length > 0 && (
                        <>
                          <div 
                            className="fixed inset-0 z-30" 
                            onClick={() => setIsVersionDropdownOpen(false)}
                          />
                          <div className="absolute bottom-full left-0 mt-1 w-48 bg-white dark:bg-[#151121] border border-gray-200 dark:border-white/10 rounded-lg shadow-lg py-1.5 z-40 max-h-60 overflow-y-auto animate-fade-in text-gray-900 dark:text-white">
                            <div className="px-3 py-1 text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider border-b border-gray-100 dark:border-white/5 mb-1 select-none">
                              Version History
                            </div>
                            {codeVersions.map((v) => (
                              <button
                                key={v.versionNumber}
                                onClick={() => {
                                  setActiveVersionNumber(v.versionNumber);
                                  setIsVersionDropdownOpen(false);
                                }}
                                className={`w-full text-left px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors flex items-center justify-between text-xs cursor-pointer ${v.versionNumber === activeVersionNumber ? 'text-[#1a6adf] dark:text-[#60aaff] font-medium bg-[#1a6adf]/5 dark:bg-[#60aaff]/5' : 'text-gray-700 dark:text-gray-300'}`}
                              >
                                <span>Version {v.versionNumber}</span>
                                <span className="text-[10px] text-gray-400 dark:text-gray-500 font-mono">
                                  {v.renderer.toUpperCase()}
                                </span>
                              </button>
                            ))}
                          </div>
                        </>
                      )}

                      <span className="hidden sm:inline">·</span>
                      <span className="font-mono text-[11px] hidden sm:inline">
                        {p5Code ? p5Code.split('\n').length : 0} lines · {p5Code ? (p5Code.length / 1024).toFixed(1) : 0} KB
                      </span>
                    </div>
                  </div>

                  {/* Right: Copy & Download tools */}
                  <div className="flex items-center gap-1">
                    <button 
                      onClick={handleCopyCode}
                      className="p-1.5 rounded-md transition-all cursor-pointer relative preview-panel-action"
                      title="Copy code"
                    >
                      {copied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                    </button>
                    <button 
                      onClick={handleDownloadCode}
                      className="p-1.5 rounded-md transition-all cursor-pointer preview-panel-action"
                      title="Download code"
                    >
                      <Download size={14} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-auto p-4">
                {activeTab === 'preview' && (
                  <div className="h-full">
                    {p5Code && activeRenderer === 'd3' ? (
                      <D3Canvas code={p5Code} width={400} height={400} />
                    ) : p5Code && activeRenderer === 'svg' ? (
                      <SVGCanvas code={p5Code} width={400} height={400} />
                    ) : p5Code && activeRenderer === 'mermaid' ? (
                      <MermaidCanvas code={p5Code} width={400} height={400} />
                    ) : p5Code ? (
                      <P5Canvas code={p5Code} width={400} height={400} />
                    ) : (
                      <div className="bg-gray-200 h-full flex items-center justify-center rounded-lg">
                        <div className="text-center text-gray-500">
                          <Wand2 size={48} className="mx-auto mb-4 opacity-50" />
                          <p className="text-lg font-semibold">No preview yet</p>
                          <p className="text-sm">Ask AI to create something visual!</p>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'code' && (
                  <div className="h-full flex flex-col">
                    <textarea
                      value={editableCode}
                      onChange={(e) => setEditableCode(e.target.value)}
                      placeholder="// p5.js code will appear here..."
                      className="flex-1 w-full bg-gray-900 text-gray-100 p-4 rounded-lg font-mono text-sm resize-none focus:outline-none focus:ring-2 focus:ring-gray-600"
                      spellCheck={false}
                    />
                    <div className="mt-2 flex justify-end">
                      <button
                        onClick={handleRunCode}
                        className="flex items-center gap-2 px-4 py-2 bg-[#60aaff]/15 border border-[#60aaff]/35 text-[#60aaff] hover:bg-[#60aaff]/25 rounded-lg transition-colors cursor-pointer text-xs font-semibold"
                      >
                        <RefreshCw size={14} />
                        Update Preview
                      </button>
                    </div>
                  </div>
                )}

                {activeTab === 'diff' && (
                  <div className="h-full">
                    <CodeDiff oldCode={previousCode} newCode={p5Code} />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      {/* Settings Modal */}
      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
    </div>
  );
};

export default GenesisApp;
