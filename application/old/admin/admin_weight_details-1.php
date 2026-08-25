<?php
 include("weight_action.php");	
?>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<script language="javascript" src="ven_weit.js"></script>
<!--<script type="text/javascript" src="weit_retrive.js"> </script>-->
<script type="text/javascript" language="javascript">

 var rowcountt=2;

function weitaddfn()
{		
	
	var newRow=document.getElementById("wet").insertRow(rowcountt);
	var oCell=newRow.insertCell(0);
	oCell.setAttribute("align","center");
	var textNode=document.createTextNode(rowcountt);
	oCell.appendChild(textNode);
	oCell=newRow.insertCell(1);
	oCell.innerHTML="<select name='stuff_"+rowcountt+"'><option>-[select]-</option><option value='DOX'>DOX</option><option value='NDOX'>NDOX</option><option value='ADDNL'>ADDNL</option></select>";
	oCell=newRow.insertCell(2);
	oCell.innerHTML="<input type='text' size='15' name='weit_"+rowcountt+"'>";
	oCell=newRow.insertCell(3);
	oCell.innerHTML="<input type='text' size='15' name='rate_"+rowcountt+"'>";
	document.form1.addrow.value=rowcountt;
	rowcountt++;
	
}
</script>

<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"><?php include("session_making.php");?></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Agreement  Entry </span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F2FAFD"><table width="69%" height="75" border="0" cellpadding="0" cellspacing="0">
<tr>
                           <td align="center" valign="middle" class="formpad" id="formbor"><form id="form1" name="form1" method="post" action="">
                             <table width="85%" height="337" border="0" cellpadding="0" cellspacing="0">
                             	<?php
									$qr="select * from t_cust_details where f_cust_id='".$_REQUEST['pid']."'";
									$sq=mysql_query($qr);
									$ro=mysql_fetch_array($sq);									
									$idd=$ro['f_cust_id'];
								?>
                               <tr>
                                 <td height="30" align="left" valign="middle" ><span class="formtxt">Company Name</span> </td>
                                 <td height="30" align="left" valign="middle">                                  
									 <input type="text" name="selcus1" id="selcus1" value="<?php echo $ro['f_comp_name']; ?>" />
                                     <input type="hidden" name="selcus" id="selcus" value="<?php echo $ro['f_cust_id']; ?>" />
                                 </td>                                    
                               </tr>
                               <tr>
                                 <td width="30%" height="30" align="left" valign="middle"><span class="formtxt">Select Vendor</span></td>
                                 <td width="70%" height="30" align="left" valign="middle">
								 <select name="selven" id="selven" >
                                   <option value="0" selected="selected">-[select]-</option>
                                   <?php
										$qry="select * from t_vendor_details";
										$sql=mysql_query($qry);
										while($rows=mysql_fetch_array($sql))
										{
										$name=$rows['f_vendor'];
										$id=$rows['f_vendor_id'];
										echo "<option value='$id'>$name</option>";												
                                        }
								    ?>
                                 </select></td>
                               </tr>
                               <tr>
                                 <td height="30" align="left" valign="middle"><label><span class="formtxt">Fuel Charge </span></label></td>
                                 <td height="30" align="left" valign="middle"><input name="fuelsel" type="text" id="fuelsel" size="15"></td>
                               </tr>
                               <tr>
                                 <td height="30" align="left" valign="middle"><label><span class="formtxt">Destination</span></label></td>
                                 <td height="30" align="left" valign="middle"><label>
                                 <select name="seldest" id="seldest">
                                 <option value="0" selected="selected">-[select]-</option>
                                   <?php
												$qry2="select * from t_country";
												$sql2=mysql_query($qry2);
												while($rows2=mysql_fetch_array($sql2))
												{
												$name1=$rows2['f_country'];
												$id1=$rows2['f_counid'];
												echo "<option value='$id1'>$name1</option>";												
                                            } ?>
                                 </select>
                                 </label></td>
                               </tr>
                               <tr>
                                 <td height="30" align="left" valign="middle">&nbsp;</td>
                                 <td height="30" align="left" valign="middle">&nbsp;</td>
                               </tr>
                               <tr>
                                 <td height="67" colspan="2" align="left" valign="middle">
								 <table width="100%" border="0" cellpadding="0" cellspacing="0" id="wet">
                                   <tr>
                                     <td width="10%" height="30" class="tttxp">Sl no </td>
                                     <td width="22%" class="tttxp">Packaged Type</td>
                                     <td width="22%" class="tttxp">Weight</td>
                                     <td width="22%" height="30" class="tttxp">Rate</td>
                                   </tr>
                                   <tr>
                                     <td height="30" align="center" valign="middle">1</td>
                                     <td height="30" align="right" valign="middle"><label>
                                     <select name="stuff_1" id="stuff_1">
                                       <option>-[select]-</option>
                                       <option value="DOX">DOX</option>
                                       <option value="NDOX">NDOX</option>
                                       <option value="ADDNL">ADDNL</option>
                                     </select>
                                     </label>
                                     </td>
                                     <td align="right" valign="middle"><input name="weit_1" type="text" id="weit_1" size="15" onBlur="weitcalc()"></td>
                                     <td height="30" align="left" valign="middle">
                                       <input name="rate_1" type="text" id="rate_1" size="15" ></td>									  
								 <td height="30" align="right" valign="middle"><input name="addval" type="button" id="addval" value="Add" onClick="weitaddfn()"></td>
                               </tr>
                                 </table></td>
                               </tr>                               
                               <tr><td height="30" align="right" valign="middle">
									  <input type="hidden" name="addrow" id="addrow"></td></tr>
                               <tr>
                                 <td height="30" align="left" valign="middle">&nbsp;</td>
                                 <td height="30" align="left" valign="middle">&nbsp;</td>
                               </tr>
                               <tr>
                                 <td height="30" colspan="2" align="center" valign="middle"><label>
                                   <input name="agree_submit" type="submit" id="agree_submit" value="Submit">
                                 </label></td>
                               </tr>
                             </table>
                             <br/>
                             <p>&nbsp;</p>
                           </form>                           						   </td>
                         </tr>
            </table>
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
