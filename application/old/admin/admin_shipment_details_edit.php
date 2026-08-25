<?php

 include("session_making.php");
 include("shipment_mod_action.php");	
 $uid=$_REQUEST['ssid'];
 $chk="select * from t_ship_details where f_ship_id='$uid'";
 $ch=mysql_query($chk);
 $c=mysql_fetch_array($ch);
 $mra=$ro['f_rateby'];
 

$qu="select sh.*,con.*,cu.*,ve.*,zo.*,zoc.* from t_ship_details AS sh LEFT JOIN t_country AS con ON con.f_counid=sh.f_destination LEFT JOIN t_cust_details AS cu ON cu.f_cust_id = sh.f_company LEFT JOIN t_vendor_details AS  ve ON ve.f_vendor_id=sh.f_vendornam  LEFT JOIN t_zone_details AS zo ON zo.f_zoid=sh.f_zone  LEFT JOIN t_zone_country AS zoc ON zoc.f_conid=sh.f_destination where f_ship_id='$uid'";

 $sq=mysql_query($qu);
 $ro=mysql_fetch_array($sq);
 $compa=$ro['f_company'];
 $custo=$ro['f_customer'];
 $ano=$ro['f_awb_no'];
 $awno=$ro['f_awb_no'];
 $vnname=$ro['f_vendornam'];
 $ve=$ro['f_vendor'];
 $ori=$ro['f_origin'];
 $ozip=$ro['f_origin_zip'];
 $dest=$ro['f_destination'];
 $dzip=$ro['f_dest_zip'];
 $styp=$ro['f_stuff_type'];
 $mrateby=$ro['f_rateby'];
 $pies=$ro['f_pieces'];
 $await=$ro['f_actual_weight'];
 $v1=$ro['f_volid'];
 $vwait=$ro['f_vol_weight'];
 $cwait=$ro['f_charged_weight'];
 $sname=$ro['f_shipper_name'];
 $sph=$ro['f_sphone'];
 $cnanm=$ro['f_consignee_name'];
 $cnam=$ro['f_comp_name'];
 $cph=$ro['f_cphone'];
 $bkdat=$ro['f_booking_date'];
 $ship=$ro['f_ship_value'];
 $fwdno=$ro['f_fwd_no'];
 $sit=$ro['f_site'];
 $charg=$ro['f_charge'];
 $ocharg=$ro['f_other_charges'];
 
 $dty=$ro['f_duty'];
 $dis=$ro['f_discount'];
 $tot=$ro['f_total'];
 $fule=$ro['f_fuelcharge'];
 $stam=$ro['f_servicetaxam'];
 $ttamo=$ro['f_total_amount'];

?>

<script language="javascript">
function second()
{


var ttyp_val=document.getElementById('st').value; 
document.getElementById('stuff1').value=ttyp_val;
}

</script>

<script type="text/javascript">
function testResult()
{
	val11 = Number(document.getElementById("actweit1").value);
	val21 = Number(document.getElementById("volweit1").value);
	if (val11>val21)
	{
		document.getElementById("charweit1").value = val11;
	}
	else
	{
		document.getElementById("charweit1").value = val21;
	}
}


function totalte()
{
	val44 = Number(document.getElementById("fuelsel1").value);
	val10 = Number(document.getElementById("charge1").value);
	val11= Number(document.getElementById("otcharge1").value);
	val12= Number(document.getElementById("duty1").value);
	val13= Number(document.getElementById("disamount1").value);
	
	    res=val10*val44/100;
	   lotot=(val10+res+val11+val12)-(val13);
	
		document.getElementById("total1").value = lotot;
}

function grandtotalte()
{
	val66 = Number(document.getElementById("tax1").value);
	val33= Number(document.getElementById("total1").value);	
	grand = val33+(val33*(val66/100));
	
	document.getElementById("toamount1").value = grand;
	document.getElementById("totam1").value = grand;
	
}

function txxfun()
{


val3 = document.getElementById("txx").value;
//alert(val3);
document.getElementById("tax1").value = val3;

}
</script>
<!--<script type="text/javascript" src="mod_vendor_select.js"> </script>-->
<!--<script type="text/javascript" src="mod_comp_select.js"> </script>-->
<script language="JavaScript" src="calendar_eu.js"></script>
<script language="javascript" src="showcalendar.js"></script>
<script type="text/javascript" language="javascript"></script>
<script type="text/javascript" src="mod_charge.js"> </script>
<link rel="stylesheet" href="calendar.css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />

<body onLoad="second()">

<input type="hidden" name="st" id="st" value="<?php echo $styp;  ?>" />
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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Shipment Detail Modify</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="f11" name="f11" method="post" action="">
                       <?php echo $r1;?><br/><table width="85%" height="477" border="0" cellpadding="0" cellspacing="0" id="formbor">
                        
                         <tr>
                           <td width="50%" height="28" align="center" valign="middle" bgcolor="#E2E2E2" ><table width="100%" border="0" align="center" cellpadding="3" cellspacing="0">
                             <tr>
                               <td width="47%" class="formtxt">Company Name</td>
                               <td width="53%"><label>
                               <input name="comp" type="hidden" id="comp" size="15" value="<?php echo $compa;?>">
                               <input name="company" type="text" id="company" size="15" value="<?php echo $cnam;?>" readonly>
                               </label></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">AWB No</span></td>
                               <td><label>
                               <input name="awb1" type="text" id="awb1" size="15" value="<?php echo $ano;?>" readonly>
                               </label></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Booking Date</span></td>
                               <td><input name="bookdat1" type="text" id="bookdat1" value="<?php echo $bkdat ; ?>" size="15"  readonly/>
                               <script language="JavaScript" type="text/javascript">
                                
                                new tcal ({
                                
                                // form name
                                
                                'formname': 'f11',
                                
                                // input name
                                
                                'controlname': 'bookdat1'
                                
                                });



</script></td>
                             </tr>
                           </table></td>
                           <td width="50%" height="28" align="center" valign="middle" bgcolor="#E2E2E2"><table width="100%" border="0" align="center" cellpadding="3" cellspacing="0"><tr><td><table width="100%" border="0" align="center" cellpadding="3" cellspacing="0">
                             <tr>
                               <td width="43%"><span class="formtxt">FWD No</span></td>
                               <td width="57%"><input name="fwd1" type="text" id="fwd1" value="<?php echo $fwdno ; ?>" size="15" /></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Site</span></td>
                               <td><input name="site1" type="text" id="site1" value="<?php echo $sit ; ?>" size="15" /></td>
                             </tr>
                           </table>                             <span class="formtxt"></span></td>
                               </tr>
                           </table></td>
                         </tr>
                         <tr>
                           <td height="106" align="center" valign="middle" id="borrit"><table width="100%" height="174" align="center" cellpadding="3" cellspacing="0">
                             <tr>
                               <td width="47%" height="20"><span class="formtxt">Origin</span></td>
                               <td width="53%"><input name="origin1" type="text" id="origin1" value="<?php echo $ori ; ?>" size="15" /></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Origin Zip Code</span></td>
                               <td><input name="ocode1" type="text" id="ocode1" value="<?php echo $ozip ; ?>" size="15" /></td>
                             </tr>
                             <tr>
                               <td class="formtxt">RateBy</td>
                               <td><label>
                                  <?php
												       if($mrateby=="Zone")
													   {
													      
													      $sel = "select zc.*,zd.* from t_zone_country AS zc LEFT JOIN t_zone_details AS zd ON zd.f_zoid =zc.f_zoneid where f_conid='$dest'";
														   $fet = mysql_query($sel);
														   $fetc = mysql_fetch_array($fet);
														   $sr=$fetc['f_zocountry'];
												             $zoid=$fetc['f_zoneid'];
															 $zo=$fetc['f_zone'];  
												     }
                                                     elseif($mrateby=="Special")
													   {
													      
													       $sel1 = "select * from t_country where f_counid='$dest'";
														   $fet1 = mysql_query($sel1);
														   $fetc1 = mysql_fetch_array($fet1); 
														   $sr=$fetc1['f_country']; 
														   $zo="***";
														  } 
														  ?>
                                 <input name="morate" type="text" id="morate" size="15" value="<?php echo $mrateby;?>">
                                 <input name="moratehid" type="hidden" id="moratehid" size="15" value="<?php echo $mrateby;?>">
                                 
                               </label></td>
                             </tr>
                             <tr>
                               <td class="formtxt">Zone</td>
                               <td><label>
                                 <input name="mozone" type="text" id="mozone" size="15" value="<?php echo $zo;?>">
                                 <input name="mozonehid" type="hidden" id="mozonehid" size="15" value="<?php echo $zoid;?>">
                               </label></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Destination </span></td>
                               <td><label>
                             
                               <input name="dest1" type="text" id="dest1" size="15" readonly value="<?php echo $sr;?>">
                               <input name="desthid" type="hidden" id="desthid" size="15" value="<?php echo $dest;?>">
                               </label></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Dectination Zip</span></td>
                               <td><input name="dcode1" type="text" id="dcode1" value="<?php echo $dzip ; ?>" size="15" readonly /></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Package Type</span></td>
                               <td><select name="stuff1" id="stuff1">
                                   <option value="0" selected="selected">-[select]-</option>
                                   <option value="DOX">DOX</option>
                                   <option value="NDOX">NDOX</option>
                                 <option value="ADDNL">ADDNL</option>
                               </select></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Pieces</span></td>
                               <td><input name="pieces1" type="text" id="pieces1" value="<?php echo $pies ; ?>" size="15" /></td>
                             </tr>
                             <tr></tr>
                           </table></td>
                           <td width="50%" align="center" valign="middle" ><table width="100%" height="185" border="0" align="center" cellpadding="0" cellspacing="0">
                             <tr>
                               <td width="43%" height="30" bordercolor="0"><span class="formtxt">Vendor Name</span></td>
                               <td width="57%" height="30" bordercolor="0"><label>
                                 <input name="vendor1" type="text" id="vendor1" size="15" readonly value="<?php echo $ve;?>">
                                 <input name="venhid" type="hidden" id="venhid" size="15" value="<?php echo $vnname; ?>">
                               </label></td>
                             </tr>
                             <tr>
                               <td height="30" bordercolor="0"><span class="formtxt">Fuel Charge</span></td>
                               <td height="30" bordercolor="0"><input name="fuelsel1" type="text" id="fuelsel1" value="<?php echo $fule ; ?>" size="15" readonly="readonly" /></td>
                             </tr>
                             <tr>
                               <td height="30" bordercolor="0"><span class="formtxt">Actual Weight</span></td>
                               <td height="30" bordercolor="0"><input name="actweit1" type="text" id="actweit1" value="<?php echo $await ; ?>" size="15"/></td>
                             </tr>
							 
							 <input type="hidden" name="vlv" id="vlv" value="<?php echo $vl; ?>" />
                             <tr>
                               <td height="30" bordercolor="0"><span class="formtxt">Vol Weight</span></td>
                               <td height="30" bordercolor="0">
			<input name="volweit1" type="text" id="volweit1" value="<?php echo $vwait ; ?>" size="15" onClick="window.open('admin_volume_details_edit.php?id=<?php echo $v1; ?>','myExample4','width=550,height=550 ,scrollbars=1,status=1,resizable=1');" readonly="readonly"/></td>
                             </tr>
                             <tr>
                               <td height="30" bordercolor="0"><span class="formtxt">Charged Weight</span></td>
                               <td height="30" bordercolor="0"><input name="charweit1" type="text" id="charweit1" value="<?php echo $cwait ; ?>" size="15"  onclick="testResult()" readonly/></td>
                             </tr>
                           </table></td>
                         </tr>
                         <tr>
                           <td align="center" valign="middle" class="bortop" id="borrit"><table width="100%" height="141" border="0" align="center" cellpadding="3" cellspacing="0">
                             <tr>
                               <td width="46%"><span class="formtxt">Shipper Name</span></td>
                               <td width="54%"><input name="shipname1" type="text" id="shipname1" value="<?php echo $sname ; ?>" size="15" readonly /></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Phone</span></td>
                               <td><input name="shipph1" type="text" id="shipph1" value="<?php echo $sph ; ?>" size="15" readonly /></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Consinee Name</span></td>
                               <td><input name="conname1" type="text" id="conname1" value="<?php echo $cnanm ; ?>" size="15" /></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Phone</span></td>
                               <td><input name="conph1" type="text" id="conph1" value="<?php echo $cph ; ?>" size="15" /></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Ship Value</span></td>
                               <td><input name="shplval1" type="text" id="shplval1" value="<?php echo $ship ; ?>" size="15" /></td>
                             </tr>
                             
                           </table></td>
                           <td align="center" valign="middle" class="bortop" ><table width="100%" height="130" border="0" cellpadding="3" cellspacing="0">
                             <tr>
                               <td><span class="formtxt">Charge </span></td>
                               <td>
							   <input name="charge1" type="text" id="charge1" value="<?php echo $charg ; ?>" size="15" readonly="readonly" onClick="chcalculate()" /></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Other Charge</span></td>
                               <td><input name="otcharge1" type="text" id="otcharge1" value="<?php echo $ocharg ; ?>" size="15" /></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Duty</span></td>
                               <td><input name="duty1" type="text" id="duty1" value="<?php echo $dty; ?>" size="15" /></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Discount Amount</span></td>
                               <td><input name="disamount1" type="text" id="disamount1" value="<?php echo $dis ; ?>" size="15" /></td>
                             </tr>
                             <tr>
                               <td width="43%"><span class="formtxt">Total</span></td>
                               <td width="57%"><input name="total1" type="text" id="total1" value="<?php echo $tot ; ?>" size="15"  readonly="readonly" onClick="totalte()"/></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Service Tax Aomunt</span></td>
                               <td><label>
                                 <input name="tax1" type="text" id="tax1" value="<?php echo $stam ; ?>" size="15" readonly="readonly" onClick="txxfun()"/>
                                 <?php 
										$taxid="select * from t_idgen where f_name='t_tax'";		
										$sq=mysql_query($taxid);
										$rw=mysql_fetch_array($sq);		
										
										$idd=$rw['f_id'];
										
										
										$qury="select * from t_tax_details where f_tax_id='$idd'";
										
										$sql=mysql_query($qury);
										$rws=mysql_fetch_array($sql);
										
										$txx=$rws['f_percent'];
								?>
                                 <input type="hidden" id="txx" name="txx" value="<?php echo $txx; ?>" />
                               </label></td>
                             </tr>
                             <tr>
                               <td><span class="formtxt">Total Amount</span></td>
                               <td><input name="toamount1" type="text" id="toamount1" value="<?php echo $ttamo ; ?>" size="15" readonly="readonly" onClick="grandtotalte()"/></td>
                             </tr>
                           </table></td>
                         </tr>
                       </table>
<p>
                         <input type="submit" name="ship_modify" id="ship_modify" value="Submit" />
                         <label>
                         <input type="submit" name="del" id="del" value="Delete">
                         </label>
</p>
            </form>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg"><?php echo $result2;?></td>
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
