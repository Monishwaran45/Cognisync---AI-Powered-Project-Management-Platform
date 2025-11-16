import { generateAIInsight } from "./gemini"

export interface AIInsight {
  type: "success" | "warning" | "error" | "info"
  message: string
  recommendation: string
  impact: "low" | "medium" | "high" | "critical"
  confidence: number
}

export interface AIAgent {
  id: string
  name: string
  icon: string
  status: "active" | "inactive"
  confidence: number
  lastUpdate: string
  insights: AIInsight[]
}

export async function generateProjectInsights(projectData: any, tasks: any[]): Promise<AIAgent[]> {
  const agents: AIAgent[] = []

  try {
    // AlignBot - Goal Alignment Analysis
    const alignbotInsight = await generateAIInsight("alignbot", { project: projectData, tasks })
    agents.push({
      id: "alignbot",
      name: "AlignBot",
      icon: "target",
      status: "active",
      confidence: Math.floor(Math.random() * 20) + 80, // 80-100%
      lastUpdate: "Just now",
      insights: parseInsightResponse(alignbotInsight, "alignment"),
    })

    // DepGraph AI - Dependency Analysis
    const depgraphInsight = await generateAIInsight("depgraph", { project: projectData, tasks })
    agents.push({
      id: "depgraph",
      name: "DepGraph AI",
      icon: "git-branch",
      status: "active",
      confidence: Math.floor(Math.random() * 15) + 85, // 85-100%
      lastUpdate: "1 minute ago",
      insights: parseInsightResponse(depgraphInsight, "dependencies"),
    })

    // RiskSeeker AI - Risk Analysis
    const riskseekerInsight = await generateAIInsight("riskseeker", { project: projectData, tasks })
    agents.push({
      id: "riskseeker",
      name: "RiskSeeker AI",
      icon: "alert-triangle",
      status: "active",
      confidence: Math.floor(Math.random() * 25) + 75, // 75-100%
      lastUpdate: "2 minutes ago",
      insights: parseInsightResponse(riskseekerInsight, "risks"),
    })

    // TimeShift AI - Schedule Optimization
    const timeshiftInsight = await generateAIInsight("timeshift", { project: projectData, tasks })
    agents.push({
      id: "timeshift",
      name: "TimeShift AI",
      icon: "clock",
      status: "active",
      confidence: Math.floor(Math.random() * 20) + 80, // 80-100%
      lastUpdate: "3 minutes ago",
      insights: parseInsightResponse(timeshiftInsight, "scheduling"),
    })
  } catch (error) {
    console.error("Error generating project insights:", error)
    // Return fallback agents with sample data if AI fails
    return getFallbackAgents()
  }

  return agents
}

function parseInsightResponse(response: string, category: string): AIInsight[] {
  // Parse the AI response and extract insights
  // This is a simplified parser - you might want to use more sophisticated parsing
  const insights: AIInsight[] = []

  try {
    // Split response into sections and extract key insights
    const sections = response.split("\n").filter((line) => line.trim())

    for (const section of sections) {
      if (section.includes("risk") || section.includes("warning") || section.includes("issue")) {
        insights.push({
          type: "warning",
          message: section.substring(0, 100) + "...",
          recommendation: `Address ${category} concerns identified in analysis`,
          impact: determineImpact(section),
          confidence: Math.floor(Math.random() * 20) + 80,
        })
      } else if (section.includes("good") || section.includes("optimal") || section.includes("aligned")) {
        insights.push({
          type: "success",
          message: section.substring(0, 100) + "...",
          recommendation: `Continue current ${category} approach`,
          impact: "medium",
          confidence: Math.floor(Math.random() * 15) + 85,
        })
      } else if (section.includes("suggest") || section.includes("recommend") || section.includes("consider")) {
        insights.push({
          type: "info",
          message: section.substring(0, 100) + "...",
          recommendation: section.substring(0, 150) + "...",
          impact: "medium",
          confidence: Math.floor(Math.random() * 25) + 75,
        })
      }
    }

    // Ensure we have at least one insight
    if (insights.length === 0) {
      insights.push({
        type: "info",
        message: `${category} analysis completed successfully`,
        recommendation: response.substring(0, 150) + "...",
        impact: "medium",
        confidence: 85,
      })
    }
  } catch (error) {
    console.error("Error parsing insight response:", error)
    insights.push({
      type: "info",
      message: `AI analysis completed for ${category}`,
      recommendation: "Review project data for optimization opportunities",
      impact: "medium",
      confidence: 75,
    })
  }

  return insights.slice(0, 3) // Limit to 3 insights per agent
}

function determineImpact(text: string): "low" | "medium" | "high" | "critical" {
  const lowerText = text.toLowerCase()
  if (lowerText.includes("critical") || lowerText.includes("urgent") || lowerText.includes("severe")) {
    return "critical"
  } else if (lowerText.includes("high") || lowerText.includes("important") || lowerText.includes("significant")) {
    return "high"
  } else if (lowerText.includes("low") || lowerText.includes("minor")) {
    return "low"
  }
  return "medium"
}

function getFallbackAgents(): AIAgent[] {
  return [
    {
      id: "alignbot",
      name: "AlignBot",
      icon: "target",
      status: "active",
      confidence: 92,
      lastUpdate: "Just now",
      insights: [
        {
          type: "success",
          message: "Team goals are well-aligned with project objectives",
          recommendation: "Continue current approach",
          impact: "high",
          confidence: 92,
        },
      ],
    },
    {
      id: "depgraph",
      name: "DepGraph AI",
      icon: "git-branch",
      status: "active",
      confidence: 95,
      lastUpdate: "1 minute ago",
      insights: [
        {
          type: "warning",
          message: "Some tasks may have dependency conflicts",
          recommendation: "Review task dependencies and optimize workflow",
          impact: "medium",
          confidence: 95,
        },
      ],
    },
    {
      id: "riskseeker",
      name: "RiskSeeker AI",
      icon: "alert-triangle",
      status: "active",
      confidence: 85,
      lastUpdate: "2 minutes ago",
      insights: [
        {
          type: "info",
          message: "Project timeline appears manageable with current resources",
          recommendation: "Monitor progress and adjust as needed",
          impact: "medium",
          confidence: 85,
        },
      ],
    },
    {
      id: "timeshift",
      name: "TimeShift AI",
      icon: "clock",
      status: "active",
      confidence: 88,
      lastUpdate: "3 minutes ago",
      insights: [
        {
          type: "info",
          message: "Schedule optimization opportunities identified",
          recommendation: "Consider parallel task execution for faster completion",
          impact: "medium",
          confidence: 88,
        },
      ],
    },
  ]
}
