import type { Run } from "../lib/type.js";
import { db } from "./db.js";

type CreateRunResult =
    | {
        success: true
        runId: number
    }
    | {
        success: false
        message: string
    }

export function createNewRuns(userId:number):CreateRunResult{
    const insert = db.prepare(`INSERT INTO runs 
        (user_id)
        VALUES
        (?)
        `)
    try{
        const result = insert.run(userId)
        if(result.changes === 1){
            return {
                success: true,
                runId: Number(result.lastInsertRowid)
            }
        }else{
            return {
                success: false,
                message: "Failed to create run. Please try again."
            }
        }
    }catch(error){
        console.error(error)
        return {
            success: false,
            message: "internal db error"
        }
    }
}

type UpdateRunResult =
    | {
        success: true
    }
    | {
        success: false
        message: string
    }

export function updateRun(runId:number, winState:boolean):UpdateRunResult{

    const columnToUpdate = winState? "wins" : "losses"
    const update = db.prepare(`UPDATE runs
        SET ${columnToUpdate} = ${columnToUpdate}+1, total_battles = total_battles + 1 
        WHERE id = ?
        `)
    try{
        const result = update.run(runId)
        if(result.changes === 0){
            return {
                success: false,
                message: "failed to update"
            }
        }
        return {
            success: true
        }
    }catch(error){
        console.error(error)
        return {
            success: false,
            message: "internal DB error"
        }
    }
}

type GetRunsResult =
    | {
        success: true
        data: Run[]
    }
    | {
        success: false
        message: string
    }

export function getRunsByUserId(userId: number):GetRunsResult {
    const query = db.prepare(`
        SELECT * FROM runs WHERE user_id = ? AND total_battles > 0
        `)
     try{
        const result = query.all(userId)
        return {
            success: true,
            data: result as Run[]
        }
    }catch(error){
        return{
            success: false,
            message: "internal DB error"
        }
    }
}