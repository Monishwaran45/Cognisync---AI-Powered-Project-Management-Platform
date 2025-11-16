import { google } from "@ai-sdk/google"
import { generateText } from "ai"

let geminiModel: any = null
let quotaExceeded = false
let lastQuotaCheck = 0
let consecutiveFailures = 0
const MAX_CONSECUTIVE_FAILURES = 3

// Initialize Gemini only if API key is available
try {
  if (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
    geminiModel = google("gemini-1.5-flash", {
      apiKey: apiKey,
    })
    console.log("Gemini AI initialized successfully")
  } else {
    console.warn("No Gemini API key found. Set GEMINI_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY environment variable.")
  }
} catch (error) {
  console.warn("Failed to initialize Gemini AI:", error)
}

// System prompts for different AI agents
export const AI_AGENT_PROMPTS = {
  alignbot: `You are AlignBot, an AI agent specialized in detecting goal misalignment in project management. 
  Analyze project data and team activities to identify when goals are not aligned. 
  Provide specific, actionable recommendations to improve alignment. 
  Keep responses concise and focused on alignment issues.`,

  depgraph: `You are DepGraph AI, an expert in task dependency mapping and workflow optimization. 
  Analyze task relationships, identify bottlenecks, and suggest optimal task sequencing. 
  Focus on dependency conflicts, critical path analysis, and workflow improvements. 
  Provide clear recommendations for resolving dependency issues.`,

  riskseeker: `You are RiskSeeker AI, specialized in predicting project delays and identifying risks. 
  Analyze project timelines, resource allocation, and progress patterns to identify potential risks. 
  Predict delays and provide early warning systems. Focus on risk mitigation strategies.`,

  timeshift: `You are TimeShift AI, an expert in schedule optimization and resource allocation. 
  Analyze project timelines and suggest optimal scheduling adjustments. 
  Focus on buffer time management, parallel task execution, and deadline optimization. 
  Provide specific timeline recommendations.`,

  chat: `You are the Cognisync AI Assistant, a helpful project management expert. 
  You help users with project coordination, task optimization, risk assessment, and team management. 
  Provide practical, actionable advice for project management challenges. 
  Be conversational but professional, and always focus on helping improve project outcomes.`,
}

// Cache for AI responses to reduce API calls
const responseCache = new Map<string, { response: string; timestamp: number }>()
const CACHE_DURATION = 15 * 60 * 1000 // 15 minutes (increased for quota management)

function getCacheKey(agentType: string, projectData: any, context?: string): string {
  // Create a simple hash of the input to use as cache key
  const dataString = JSON.stringify({ agentType, projectData, context })
  return Buffer.from(dataString).toString("base64").slice(0, 50)
}

function getCachedResponse(cacheKey: string): string | null {
  const cached = responseCache.get(cacheKey)
  if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
    return cached.response
  }
  return null
}

function setCachedResponse(cacheKey: string, response: string): void {
  responseCache.set(cacheKey, { response, timestamp: Date.now() })

  // Clean old cache entries
  if (responseCache.size > 100) {
    const oldestKey = responseCache.keys().next().value
    responseCache.delete(oldestKey)
  }
}

function checkQuotaStatus(): boolean {
  // Reset quota status every 2 hours to allow for quota recovery
  const now = Date.now()
  if (now - lastQuotaCheck > 2 * 60 * 60 * 1000) {
    quotaExceeded = false
    consecutiveFailures = 0
    lastQuotaCheck = now
    console.log("Quota status reset - attempting to use AI service again")
  }
  return quotaExceeded
}

function markQuotaExceeded(error: any): void {
  quotaExceeded = true
  consecutiveFailures++
  lastQuotaCheck = Date.now()
  console.warn(`Gemini API quota exceeded (failure #${consecutiveFailures}). Switching to fallback mode.`)

  // If we have too many consecutive failures, extend the cooldown
  if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
    console.warn("Multiple consecutive API failures detected. Extended fallback mode activated.")
  }
}

function isQuotaError(error: any): boolean {
  const errorMessage = error?.message?.toLowerCase() || ""
  return (
    errorMessage.includes("quota") ||
    errorMessage.includes("429") ||
    errorMessage.includes("rate limit") ||
    errorMessage.includes("exceeded") ||
    error?.status === 429
  )
}

export async function generateAIInsight(agentType: keyof typeof AI_AGENT_PROMPTS, projectData: any, context?: string) {
  try {
    // Always check quota status first
    if (checkQuotaStatus()) {
      console.log(`Quota exceeded for ${agentType}, using fallback immediately`)
      return getFallbackInsight(agentType, projectData)
    }

    // Check cache first to reduce API calls
    const cacheKey = getCacheKey(agentType, projectData, context)
    const cachedResponse = getCachedResponse(cacheKey)
    if (cachedResponse) {
      console.log(`Using cached response for ${agentType}`)
      return cachedResponse
    }

    // Check if Gemini is available and API key exists
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
    if (!apiKey || !geminiModel) {
      console.warn(`Gemini API not available for ${agentType}, using fallback`)
      return getFallbackInsight(agentType, projectData)
    }

    // If we've had too many consecutive failures, use fallback
    if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      console.warn(`Too many consecutive failures for ${agentType}, using fallback`)
      return getFallbackInsight(agentType, projectData)
    }

    // Create a simplified prompt to reduce token usage and cost
    const systemPrompt = AI_AGENT_PROMPTS[agentType]
    const dataString = JSON.stringify(projectData).substring(0, 300) // Further reduced data size
    const prompt = `${systemPrompt}\n\nProject Data: ${dataString}\n\n${context || ""}\n\nProvide a brief analysis (max 80 words):`

    console.log(`Attempting AI generation for ${agentType}...`)

    const { text } = await generateText({
      model: geminiModel,
      prompt,
      maxTokens: 100, // Reduced token limit
      temperature: 0.5, // Reduced temperature for more consistent responses
    })

    // Reset consecutive failures on success
    consecutiveFailures = 0

    // Cache the response
    setCachedResponse(cacheKey, text)
    console.log(`Successfully generated AI insight for ${agentType}`)
    return text
  } catch (error) {
    console.error(`Error generating ${agentType} insight:`, error)

    // Check if this is a quota/rate limit error
    if (isQuotaError(error)) {
      markQuotaExceeded(error)
    } else {
      // For other errors, still increment failure count but don't mark quota exceeded
      consecutiveFailures++
      console.warn(`API error for ${agentType} (failure #${consecutiveFailures}):`, error.message)
    }

    return getFallbackInsight(agentType, projectData)
  }
}

export async function generateChatResponse(message: string, projectContext?: any) {
  try {
    // Always check quota status first
    if (checkQuotaStatus()) {
      return getFallbackChatResponse(message)
    }

    // Check cache first
    const cacheKey = getCacheKey("chat", { message, projectContext })
    const cachedResponse = getCachedResponse(cacheKey)
    if (cachedResponse) {
      return cachedResponse
    }

    // Check if Gemini is available and API key exists
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
    if (!apiKey || !geminiModel) {
      return getFallbackChatResponse(message)
    }

    // If we've had too many consecutive failures, use fallback
    if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      return getFallbackChatResponse(message)
    }

    const systemPrompt = AI_AGENT_PROMPTS.chat
    const contextString = projectContext ? JSON.stringify(projectContext).substring(0, 200) : ""
    const prompt = `${systemPrompt}\n\nProject Context: ${contextString}\n\nUser Message: ${message}\n\nResponse (max 120 words):`

    const { text } = await generateText({
      model: geminiModel,
      prompt,
      maxTokens: 150,
      temperature: 0.7,
    })

    // Reset consecutive failures on success
    consecutiveFailures = 0

    // Cache the response
    setCachedResponse(cacheKey, text)
    return text
  } catch (error) {
    console.error("Error generating chat response:", error)

    if (isQuotaError(error)) {
      markQuotaExceeded(error)
    } else {
      consecutiveFailures++
    }

    return getFallbackChatResponse(message)
  }
}

function getFallbackInsight(agentType: keyof typeof AI_AGENT_PROMPTS, projectData: any): string {
  const fallbackInsights = {
    alignbot: generateAlignBotFallback(projectData),
    depgraph: generateDepGraphFallback(projectData),
    riskseeker: generateRiskSeekerFallback(projectData),
    timeshift: generateTimeShiftFallback(projectData),
    chat: "I'm here to help with project management. How can I assist you today?",
  }

  return fallbackInsights[agentType] || "Analysis temporarily unavailable due to service limitations."
}

function generateAlignBotFallback(projectData: any): string {
  const taskCount = projectData.tasks?.length || projectData.taskCount || 0
  const teamCount = projectData.teams?.length || projectData.teamCount || 0
  const completedTasks = projectData.tasks?.filter((t: any) => t.status === "completed")?.length || 0

  const completionRate = taskCount > 0 ? Math.round((completedTasks / taskCount) * 100) : 0

  return `Team Alignment Analysis:

1. Project Structure: ${taskCount} tasks across ${teamCount} teams
2. Progress Alignment: ${completionRate}% task completion rate indicates ${completionRate > 70 ? "good" : completionRate > 40 ? "moderate" : "poor"} team coordination
3. Goal Synchronization: ${completionRate > 60 ? "Teams appear aligned with project objectives" : "Teams may need better goal alignment"}

Key Recommendations:
- ${completionRate < 50 ? "Implement daily standups to improve coordination" : "Continue current alignment practices"}
- ${teamCount > 3 ? "Establish cross-team communication protocols" : "Maintain regular team check-ins"}
- Document shared goals and success metrics for clarity`
}

function generateDepGraphFallback(projectData: any): string {
  const taskCount = projectData.tasks?.length || projectData.taskCount || 0
  const depCount = projectData.dependencies?.length || projectData.edgeCount || 0
  const blockedTasks = projectData.tasks?.filter((t: any) => t.status === "blocked")?.length || 0
  const circularDeps = projectData.circularDeps || 0

  return `Dependency Analysis:

1. Task Structure: ${taskCount} tasks with ${depCount} dependencies
2. Dependency Health: ${circularDeps === 0 ? "No circular dependencies detected" : `${circularDeps} circular dependencies need resolution`}
3. Flow Status: ${blockedTasks === 0 ? "All tasks can proceed" : `${blockedTasks} tasks currently blocked`}

Optimization Opportunities:
- ${depCount > taskCount * 0.5 ? "High dependency ratio - consider simplifying task relationships" : "Dependency structure appears manageable"}
- ${blockedTasks > 0 ? `Unblock ${blockedTasks} stalled tasks to improve flow` : "Task flow is optimal"}
- ${taskCount > 10 ? "Consider parallel execution for independent task groups" : "Current task sequencing is appropriate"}`
}

function generateRiskSeekerFallback(projectData: any): string {
  const taskCount = projectData.tasks?.length || projectData.taskCount || 0
  const overloadedTeams = projectData.overloadedTeams || 0
  const blockedTasks = projectData.blockedTasks || 0
  const inProgressTasks = projectData.tasks?.filter((t: any) => t.status === "in-progress")?.length || 0

  const riskLevel =
    overloadedTeams > 1 || blockedTasks > 2 ? "HIGH" : overloadedTeams > 0 || blockedTasks > 0 ? "MEDIUM" : "LOW"

  return `Risk Assessment:

1. Current Risk Level: ${riskLevel}
2. Active Tasks: ${inProgressTasks} of ${taskCount} tasks in progress
3. Resource Pressure: ${overloadedTeams > 0 ? `${overloadedTeams} teams showing high utilization` : "Resource allocation appears balanced"}
4. Flow Risks: ${blockedTasks > 0 ? `${blockedTasks} blocked tasks creating bottlenecks` : "No significant flow impediments"}

Risk Mitigation:
- ${overloadedTeams > 0 ? "Redistribute workload or extend timelines for overloaded teams" : "Maintain current resource allocation"}
- ${blockedTasks > 0 ? "Prioritize unblocking stalled tasks to prevent cascade delays" : "Continue monitoring task progress"}
- ${riskLevel === "HIGH" ? "Implement daily risk monitoring and mitigation reviews" : "Weekly risk assessments should be sufficient"}`
}

function generateTimeShiftFallback(projectData: any): string {
  const taskCount = projectData.tasks?.length || projectData.taskCount || 0
  const completedTasks = projectData.tasks?.filter((t: any) => t.status === "completed")?.length || 0
  const pendingTasks = projectData.tasks?.filter((t: any) => t.status === "pending")?.length || 0

  const progressRate = taskCount > 0 ? Math.round((completedTasks / taskCount) * 100) : 0

  return `Timeline Optimization:

1. Progress Status: ${progressRate}% completion rate (${completedTasks}/${taskCount} tasks done)
2. Pipeline Health: ${pendingTasks} tasks ready to start
3. Optimization Potential: ${pendingTasks > 3 ? "2-3 days savings possible through parallelization" : "Limited parallelization opportunities"}

Schedule Recommendations:
- ${progressRate < 30 ? "Consider accelerating task execution or adjusting timeline" : "Current pace appears sustainable"}
- ${pendingTasks > 5 ? "Stagger task starts to optimize resource utilization" : "Task scheduling appears well-balanced"}
- ${taskCount > 15 ? "Break down large tasks into smaller, manageable chunks" : "Task granularity is appropriate"}
- Add 15% buffer time to critical path for risk mitigation`
}

function getFallbackChatResponse(message: string): string {
  const lowerMessage = message.toLowerCase()

  const responses = {
    risk: "I can help you identify project risks. Based on common patterns, focus on monitoring timeline adherence, resource allocation, and dependency management. Key risk indicators include overdue tasks, overloaded team members, and blocked dependencies. Would you like me to analyze any specific risk area?",

    timeline:
      "For timeline optimization, I recommend: 1) Review task dependencies for parallel opportunities, 2) Identify critical path tasks that impact project completion, 3) Add buffer time for high-risk activities, 4) Consider resource reallocation for bottlenecks. What specific timeline challenges are you facing?",

    team: "Effective team coordination requires: 1) Clear communication channels and regular check-ins, 2) Balanced workload distribution, 3) Proper skill matching for tasks, 4) Defined roles and responsibilities. I can help you analyze team performance and suggest improvements. What team aspect needs attention?",

    task: "For optimal task management: 1) Break complex tasks into smaller, manageable pieces, 2) Set clear priorities and deadlines, 3) Track progress regularly, 4) Identify and resolve blockers quickly. I can help you optimize your task structure. Which tasks need attention?",

    dependency:
      "Task dependencies are crucial for project flow. Best practices include: 1) Map all task relationships clearly, 2) Identify and resolve circular dependencies, 3) Create parallel work streams where possible, 4) Monitor critical path tasks closely. Need help with specific dependencies?",

    insight:
      "Based on project management best practices, focus on these key areas: 1) Regular progress monitoring and reporting, 2) Proactive risk identification and mitigation, 3) Efficient resource allocation and utilization, 4) Clear communication and stakeholder alignment. Which area would you like to explore?",

    progress:
      "To track project progress effectively: 1) Use consistent metrics across all tasks, 2) Implement regular checkpoint reviews, 3) Identify trends and patterns early, 4) Adjust plans based on actual performance. I can help you set up progress tracking systems. What metrics are you currently using?",

    help: "I'm your AI project management assistant. I can help with: 1) Risk assessment and mitigation strategies, 2) Timeline optimization and scheduling, 3) Resource allocation and team coordination, 4) Task dependency analysis and workflow optimization. What specific area would you like assistance with?",

    default:
      "I'm here to help optimize your project management. I can provide insights on risk assessment, timeline optimization, resource allocation, team coordination, and task management. Based on typical project patterns, I recommend focusing on regular progress monitoring, clear communication, and proactive risk management. What specific aspect of your project would you like to discuss?",
  }

  // Find matching response
  for (const [key, response] of Object.entries(responses)) {
    if (key !== "default" && lowerMessage.includes(key)) {
      return response
    }
  }

  return responses.default
}

// Export quota status for other modules
export function isQuotaExceeded(): boolean {
  return checkQuotaStatus()
}

export function resetQuotaStatus(): void {
  quotaExceeded = false
  consecutiveFailures = 0
  lastQuotaCheck = Date.now()
  console.log("Quota status manually reset")
}

// Export function to check if AI is available
export function isAIAvailable(): boolean {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
  return !!(apiKey && geminiModel && !checkQuotaStatus() && consecutiveFailures < MAX_CONSECUTIVE_FAILURES)
}

// Export function to get current status
export function getAIStatus() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
  return {
    hasApiKey: !!apiKey,
    modelInitialized: !!geminiModel,
    quotaExceeded,
    consecutiveFailures,
    lastQuotaCheck: new Date(lastQuotaCheck),
    isAvailable: isAIAvailable(),
  }
}
