<?php 
include("session_making.php");
 include("customer_action.php");
?>
<script language="JavaScript" src="calendar_eu.js"></script>
<script language="javascript" src="showcalendar.js"></script>
<link rel="stylesheet" href="calendar.css" />
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<script language="javascript">
function check()
{
valid=document.form1;
 if(valid.cuname.value=="")
 {
	  alert("please enter customer name");
	   valid.cuname.focus(); 
	   return false;	
 } 
 
 
 if(valid.coname.value=="")
 {
	  alert("please enter company name");
	   valid.coname.focus(); 
	   return false;	
 } 
 
 if(valid.addr.value=="")
 {
	  alert("please enter adderess");
	   valid.addr.focus(); 
	   return false;	
 } 
 
 var str2=valid.pho.value;
	str2=str2.toString();
    if(valid.pho.value=="") 
	{ 
	 alert("Please enter mobileno");
	valid.pho.focus();
	 return false;	
	}
    else if(isNaN(str2))
	{ 
	alert("Phone no must be in number");
	 valid.pho.focus(); 
	 return false;	
	}
	
 /* var filter  = /^([a-zA-Z0-9_\.\-])+\@(([a-zA-Z0-9\-])+\.)+([a-zA-Z0-9]{2,4})+$/;
	if(valid.email.value=="") 
	{  
		alert("Please enter your emailid");	
		valid.email.focus(); 
		return false;
	}*/
	else if (!(filter.test(valid.email.value)))
	 {  
	 alert("Please enter valid emailid");
	 valid.email.focus();
	  return false;	
	}	
 
 

	
}
	</script>

<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Customer Details</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F2FAFD">
        <form id="form1" name="form1" method="post" action="" onSubmit="return check();">
                       <table width="550" border="0" cellpadding="0" cellspacing="0">
                       	 <tr><td>&nbsp;</td></tr>
                         <tr>
                           <td width="189" align="left" valign="middle" class="formtxt">Customer Name</td>
                           <td width="361" align="left" valign="middle"><input name="cuname" type="text" id="cuname" size="20" /></td>
                         </tr>
                         <tr><td height="7"></td></tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Company Name</td>
                           <td align="left" valign="middle"><label>
                             <input type="text" name="coname" id="coname">
                           </label></td>
                         </tr>
                         <tr><td height="7"></td></tr>
                         <tr>
                           <td align="left" valign="top" class="formtxt">Address</td>
                           <td align="left" valign="middle"><label>
                           <textarea name="addr" cols="20" rows="3" id="addr"></textarea>
                           </label></td>
                         </tr>
                         <tr><td height="7"></td></tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Phone</td>
                           <td align="left" valign="middle"><label>
                             <input name="pho" type="text" id="pho" size="20" />
                           </label></td>
                         </tr>
                         <tr><td height="7"></td></tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">E-Mail</td>
                           <td align="left" valign="middle"><label>
                             <input name="email" type="text" id="email" size="20" />
                           </label></td>
                         </tr>
                         <tr><td height="7"></td></tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Agreement Date</td>
                           <td align="left" valign="middle"><label>
                             <input name="agree" type="text" id="agree" size="20" />
								<script language="JavaScript" type="text/javascript">                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'agree'                                
                                });
								</script>
                           </label></td>
                         </tr>
                         <tr><td height="7"></td></tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Valid From</td>
                           <td align="left" valign="middle"><label>
                             <input name="vfrom" type="text" id="vfrom" size="20" />
                             <script language="JavaScript" type="text/javascript">                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'vfrom'                                
                                });
							</script>
                           </label></td>
                         </tr>
                         <tr><td height="7"></td></tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Valid Upto</td>
                           <td align="left" valign="middle"><label>
                             <input name="vupto" type="text" id="vupto" size="20" />
                             <script language="JavaScript" type="text/javascript">                                
                                new tcal ({                                
                                // form name                                
                                'formname': 'form1',                                
                                // input name                                
                                'controlname': 'vupto'                                
                                });
							</script>
                           </label></td>
                         </tr>
                         <tr><td height="7"></td></tr>
                         <tr>
                           <td align="left" valign="middle" class="formtxt">Status</td>
                           <td align="left" valign="middle"><label>
                             <select name="status" id="status">
                               <option value="0" selected="selected">-[select]-</option>
                               <option value="Active">Active</option>
                               <option value="InActive">InActive</option>
                             </select>
                           </label></td>
                         </tr>
                         <tr><td height="7"></td></tr>
                         <tr>
                           <td colspan="2" align="center" valign="middle"><label>
                             <input type="submit" name="cus_submit" id="cus_submit" value="Submit" />
                           </label></td>
                         </tr>
                       </table>
            </form>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg"><?php echo $result1;?></td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
