import type { Request, Response } from "express"
import { findExistingUser } from "../db/auth.js";
import { getRunsByUserId } from "../db/runs.js";
import { customAlphabet } from "nanoid";
import { playerToken } from "./matchController.js";
// import { guestManager } from "../services/guestManager.js";

export function getLoggedUser(req: Request, res: Response){
    const session = req.session
    // console.log(playerToken(req))
    if(session.isGuest){
        return res.json({ "isLoggedIn": false, "token": playerToken(req)})
    }
    if(session.userId){
        const result = findExistingUser(session.userId)
        if(result.success){
            return res.json(
                { 
                    "isLoggedIn": true, 
                    "name": result.data?.username,
                    "token": playerToken(req)
                })
        }else if(result.message === "User not found"){
            return res.status(404).json(result.message)
        }else{
            return res.status(500).json({ "error": "Internal server error" })
        }
    }else{
        mintGuestToken(req)
        return res.json({ "isLoggedIn": false, "token": playerToken(req)})
    }
}

export function mintGuestToken(req: Request){
    const session = req.session
    // session.userId = guestManager.createGuestId()
    session.isGuest = true;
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