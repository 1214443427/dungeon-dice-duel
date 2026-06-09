import type { Request, Response } from "express"
import { findExistingUser } from "../db/auth.js";
import { getRunsByUserId } from "../db/runs.js";
import { customAlphabet } from "nanoid";

export function getLoggedUser(req: Request, res: Response){
    const session = req.session
    if(session.isGuest){
        return res.json({ "isLoggedIn": false })
    }
    if(session.userId){
        const result = findExistingUser(session.userId)
        if(result.success){
            return res.json(
                { 
                    "isLoggedIn": true, 
                    "name": result.data?.username
                })
        }else if(result.message === "User not found"){
            return res.status(404).json(result.message)
        }else{
            return res.status(500).json({ "error": "Internal server error" })
        }
    }else{
        session.userId = Number(customAlphabet('0123456789', 10)());
        session.isGuest = true;
        return res.json({ "isLoggedIn": false })
    }
}

export function getUserStats(req: Request, res: Response){
    const session = req.session
    if(session.userId){
        const result = getRunsByUserId(session.userId);
        if(result.success){
            return res.json(result.data)
        }else{
            return res.status(500).json({ "error": "Internal server error" })
        }
    }else{
        return res.status(401).json({ "error": "You must be logged in to view this" })
    }
}