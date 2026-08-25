<?php
include("session_making.php");
 include("shipment_action.php");
 include('../connection.php');
 $qry="select * from t_idgen where f_name='t_shipment'";
  $qr=mysql_query($qry);
  $res=mysql_fetch_array($qr);
  $pid=$res['f_id'];
  $c=$pid+1;
?>
<link href="styles.css" rel="stylesheet" type="text/css" />
<link rel="stylesheet" href="calendar.css" />
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />

<script language="JavaScript" src="calendar_eu.js"></script>
<script language="javascript" src="showcalendar.js"></script>
<!--<script type="text/javascript" src="company.js"> </script>-->
<script type="text/javascript" src="charge.js"> </script>
<script type="text/javascript" src="awbcompany.js"> </script>
<script type="text/javascript" src="rateby.js"> </script>
<script type="text/javascript" src="zone.js"> </script>
<script type="text/javascript" src="ship_fuel.js"> </script>
<script type="text/javascript">
function testResults()
{
	val1 = Number(document.getElementById("actweit").value);
	val2 = Number(document.getElementById("volweit").value);
	if (val1>val2)
	{
		document.getElementById("charweit").value = val1;
	}
	else
	{
		document.getElementById("charweit").value = val2;
	}
}

function totaltest()
{
	val44 = Number(document.getElementById("fuelsel").value);
	val10 = Number(document.getElementById("charge").value);
	val11= Number(document.getElementById("otcharge").value);
	val12= Number(document.getElementById("duty").value);
	val13= Number(document.getElementById("disamount").value);
	
	    res=val10*val44/100;
	   lotot=(val10+res+val11+val12)-(val13);
	
		document.getElementById("total").value = Math.round(lotot);
	
}
function grandtotaltest()
{
	
	val66 = Number(document.getElementById("tax").value);
	val33= Number(document.getElementById("total").value);	
	grand = val33+(val33*(val66/100));
	
	document.getElementById("toamount").value =Math.round(grand);
	document.getElementById("totam").value = Math.round(grand);
	  /* grtot=
		document.getElementById("toamount").value = grtot;*/
	
}

/*function fun()
{
val3 = Number(document.getElementById("charweit").value);
val4 = Number(document.getElementById("ser").value);

//alert(val3);
//alert(val4);

cal = (val4/100)*val3;
document.getElementById("tax").value = cal;

}
*/

function txfun()
{


val3 = document.getElementById("tx").value;
//alert(val3);
document.getElementById("tax").value = val3;

}

/*function chargefun()
{


var val7 = document.getElementById("charg").value;
alert(val7);
document.getElementById("charge").value = val7;

}
*/
/*function chfun()
{
val4 = document.getElementById("char").value;


//alert(val3);
//alert(val4);

cal = (val4/100)*val3;
document.getElementById("tax").value = cal;

}*/

</script>

<script language="javascript">
function check()
{
valid=document.f1;

var str2=valid.awb.value;
	str2=str2.toString();
    if(valid.awb.value=="") 
	{ 
	 alert("Please enter awb no");
	valid.awb.focus();
	 return false;	
	}
    else if(isNaN(str2))
	{ 
	alert("awb no must be in number");
	 valid.awb.focus(); 
	 return false;	
	}
	
 if(valid.origin.value=="")
 {
	  alert("please enter origin name");
	   valid.origin.focus(); 
	   return false;	
 } 
 
 var str3=valid.pieces.value;
	str3=str3.toString();
    if(valid.pieces.value=="") 
	{ 
	 alert("Please enter pieces");
	valid.pieces.focus();
	 return false;	
	}
    else if(isNaN(str3))
	{ 
	alert("pieces must be in number");
	 valid.pieces.focus(); 
	 return false;	
	}
 
 if(valid.shipname.value=="")
 {
	  alert("please enter shipper name");
	   valid.shipname.focus(); 
	   return false;	
 } 
 
 if(valid.conname.value=="")
 {
	  alert("please enter consinee name");
	   valid.conname.focus(); 
	   return false;	
 } 
 
/* var str4=valid.shplval.value;
	str4=str4.toString();
    if(valid.shplval.value=="") 
	{ 
	 alert("Please enter shpl value");
	valid.shplval.focus();
	 return false;	
	}
    else if(isNaN(str4))
	{ 
	alert("shpl value must be in number");
	 valid.shplval.focus(); 
	 return false;	
	}*/
	
  
 
 

	
}
	</script>
	
<script type="text/javascript">
function toggleField(val) {

var a = document.getElementById('ch');
(val == "Cash")?  a.style.display = 'block' : a.style.display = 'none';

var a1 = document.getElementById('cheque');
(val == "Cash")?  a1.style.display = 'block' : a1.style.display = 'none';

var b = document.getElementById('tot');
(val == "Cash")?  b.style.display = 'block' : b.style.display = 'none';

var b1 = document.getElementById('totam');
(val == "Cash")?  b1.style.display = 'block' : b1.style.display = 'none';

var c = document.getElementById('pay');
(val == "Cash")?  c.style.display = 'block' : c.style.display = 'none';

var c1 = document.getElementById('payam');
(val == "Cash")?  c1.style.display = 'block' : c1.style.display = 'none';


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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Shipment Details</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <br />
<form id="f1" name="f1" method="post" action="" onSubmit="return check();">
                       <table width="77%" height="523" border="0" cellpadding="0" cellspacing="0" id="formbor">
                         <tr>
                           <td width="57%" height="28" align="left" valign="middle"   ><label></label>
                             <table width="100%" height="84" border="0" cellpadding="3" cellspacing="0">
                               <tr>
                                 <td width="38%" height="28" bgcolor="#E2E2E2"><span class="formtxt">AWB No</span></td>
                                 <td width="62%" bgcolor="#E2E2E2"><input name="awb" type="text" id="awb" size="15" onBlur="findfn(this.value);"/>
                                 <label>
                                 <input name="st" type="text" id="st" size="11" readonly>
                                 </label></td>
                               </tr>
                               <tr>
                                 <td height="28" align="left" valign="middle" bgcolor="#E2E2E2" class="formtxt">Company Name</td>
                                 <td bgcolor="#E2E2E2"><label></label>
                                 <label>
                                 <select name="comname" id="comname" onChange="compawb(this.value)">
                                   <option value="0">-[select]-</option>
                                   <?php
												$qry="select * from t_cust_details";
												$sql=mysql_query($qry);
												while($rows=mysql_fetch_array($sql))
												{
												$nam=$rows['f_comp_name'];
												$idd=$rows['f_cust_id'];
												echo "<option value='$idd'>$nam</option>";												
                                                } 
											?>
                                 </select>
                                 </label></td>
                               </tr>
                               <tr>
                                 <td height="28" bgcolor="#E2E2E2"><span class="formtxt">Booking Date</span></td>
                                 <td bgcolor="#E2E2E2"><input name="bookdat" type="text" id="bookdat" size="15" />
                                  <script language="JavaScript" type="text/javascript">
                                
                                new tcal ({
                                
                                // form name
                                
                                'formname': 'f1',
                                
                                // input name
                                
                                'controlname': 'bookdat'
                                
                                });



</script></td>
                               </tr>
                           </table></td>
                           <td width="43%" height="28" align="left" valign="middle" bgcolor="#E2E2E2" class="formtxt" ><table width="100%" border="0" align="center" cellpadding="3" cellspacing="0">
                             <tr>
                               <td width="48%">FWD No</td>
                               <td width="52%"><input name="fwd" type="text" id="fwd" size="15" /></td>
                             </tr>
                             <tr>
                               <td>Site</td>
                               <td><input name="site" type="text" id="site" size="15" /></td>
                             </tr>
                           </table>                             <label></label></td>
                         </tr>
                         <tr>
                           <td height="106" align="center" valign="middle" id="borrit"><table width="100%" height="174" align="center" cellpadding="0" cellspacing="0">
                             <tr>
                               <td width="39%" height="30"><span class="formtxt">Origin</span></td>
                               <td width="61%"><input name="origin" type="text" id="origin" size="15" /></td>
                             </tr>
                             <tr>
                               <td height="30"><span class="formtxt">Origin Zip Code</span></td>
                               <td><input name="ocode" type="text" id="ocode" size="15" /></td>
                             </tr>
                             <tr>
                               <td height="30" class="formtxt">Rate By</td>
                               <td><label>
                                 <select name="shrateby" id="shrateby" onChange="findrateby(this.value);">
                                    <option value="select" selected>-[select]-</option>
                                   <option value="Zone">Zone</option>
                                   <option value="Special">Special</option>
                                 </select>
                               </label></td>
                             </tr>
                             <tr>
                               <td height="30" class="formtxt">Zone</td>
                               <td><label>
                                 <select name="shzone" id="shzone" onChange="findzone(this.value);">
                                   <option value="select">-[select]-</option>
                                 </select>
                               </label></td>
                             </tr>
                             <tr>
                               <td height="30"><span class="formtxt">Destination </span></td>
                               <td><label>
                                 <select name="dest" id="dest">
                                 <option value="0" selected="-[select]-">-[select]-</option>
                                   
                                </select>
							
                               </label></td>
                             </tr>
                             <tr>
                               <td height="30"><span class="formtxt">Destination Zip</span></td>
                               <td><input name="dcode" type="text" id="dcode" size="15" /></td>
                             </tr>
                             <tr>
                               <td height="30"><span class="formtxt">Package Type</span></td>
                               <td><select name="stuff" id="stuff">
                                   <option value="0" selected="selected">-[select]-</option>
                                   <option value="DOX">DOX</option>
                                   <option value="NDOX">NDOX</option>
                                   <option value="ADDNL">ADDNL</option>
                               </select></td>
                             </tr>
                             <tr>
                               <td height="30"><span class="formtxt">Pieces</span></td>
                               <td><input name="pieces" type="text" id="pieces" size="15" /></td>
                             </tr>
                             <tr></tr>
                           </table></td>
                           <td align="center" valign="middle" >
                           <table width="100%" height="130" border="0" cellpadding="3" cellspacing="0">
                           
                             <tr>
                               <td width="48%" height="30"><span class="formtxt">Vendor Name</span></td>
                               <td width="52%"><label>
                               <select name="vendor" id="vendor" onChange="shipfnfuel(this.value);">
                                      <option selected>-[select]-</option>
                                      <?php
												$qry23="select * from t_vendor_details";
												$sql23=mysql_query($qry23);
												while($rows23=mysql_fetch_array($sql23))
												{
												$name13=$rows23['f_vendor'];
												$id13=$rows23['f_vendor_id'];
												echo "<option value='$id13'>$name13</option>";												
                                            } ?>
                                    </select>
                               </label></td>
                             </tr>
                          
                            
                             <tr>
                               <td height="30"><span class="formtxt">Fuel Charge</span></td>
                               <td><label>
                                 <input name="fuelsel" type="text" id="fuelsel" size="15"  />
                               </label></td>
                             </tr>
                             <tr>
                               <td height="30"><span class="formtxt">Actual Weight</span></td>
                               <td><input name="actweit" type="text" id="actweit" size="15" /></td>
                             </tr>
                             <tr>
                               <td height="30"><span class="formtxt">Vol Weight</span></td>
                               <td>
							    <input name="volwitid" type="hidden" id="volwitid" size="15" />
                               <input name="volweit" type="text" id="volweit" onClick="window.open('admin_volume_details.php','myExample4','width=550,height=550 ,scrollbars=1,status=1,resizable=1');" size="15"  readonly="readonly" /></td>
                             </tr>
                             <tr>
                               <td height="30"><span class="formtxt">Charged Weight</span></td>
                              
                               <td>
							   <input name="charweit" type="text" id="charweit" onClick="testResults()" size="15"  readonly="readonly"/></td>
                             </tr>
                           </table></td>
                         </tr>
                         <tr>
                           <td align="center" valign="middle" class="bortop" id="borrit"><table width="100%" height="141" border="0" align="center" cellpadding="3" cellspacing="0">
                             <tr>
                               <td width="38%" height="30"><span class="formtxt">Shipper Name</span></td>
                               <td width="62%"><input name="shipname" type="text" id="shipname" size="15" /></td>
                             </tr>
                             
                             <tr>
                               <td height="30"><span class="formtxt">Phone</span></td>
                               <td><input name="shipph" type="text" id="shipph" size="15" /></td>
                             </tr>
                             <tr>
                               <td height="30"><span class="formtxt">Consinee Name</span></td>
                               <td><input name="conname" type="text" id="conname" size="15" /></td>
                             </tr>
                             <tr>
                               <td height="30"><span class="formtxt">Phone</span></td>
                               <td><input name="conph" type="text" id="conph" size="15" /></td>
                             </tr>
                             <tr>
                               <td height="30"><span class="formtxt">Ship Value</span></td>
                               <td><input name="shplval" type="text" id="shplval" size="15" /></td>
                             </tr>
                           </table></td>
                         <td align="center" valign="middle" bgcolor="#F2FAFD" class="bortop">
						 <table width="100%" height="210" border="0" align="center" cellpadding="0" cellspacing="0">
						  
							 
							  
							   <input type="hidden" id="charg" name="charg" value="<?php echo $tot; ?>" />

                               <tr>
                                 <td height="30"><span class="formtxt">Charge </span></td>
                                 <td>
								 <input name="charge" type="text" id="charge" onClick="calculate()" size="15" readonly="readonly" /></td>
                               </tr>
                               <tr>
                                 <td height="30"><span class="formtxt">Other Charge</span></td>
                                 <td><input name="otcharge" type="text" id="otcharge" size="15" /></td>
                               </tr>
                               <tr>
                                 <td height="30"><span class="formtxt">Duty</span></td>
                                 <td><input name="duty" type="text" id="duty" size="15" /></td>
                               </tr>
                               <tr>
                                 <td height="30"><span class="formtxt">Discount Amount</span></td>
                                 <td><input name="disamount" type="text" id="disamount" size="15" ?></td>
                               </tr>
                               <tr>
                                 <td height="30"><span class="formtxt">Total</span></td>
                                 <td><input name="total" type="text" id="total" onClick="totaltest()" size="15"  readonly="readonly"/></td>
                               </tr>
                               <tr>
                               <?php
							   /*$cha=$_REQUEST['charge'];
									$qry="select * from t_idgen where f_name='t_tax'";
									$qr=mysql_query($qry);
									$res=mysql_fetch_array($qr);
									
									$id=$res['f_id'];
									
									
									$qry="select * from t_tax_details where f_tax_id='$id'";
									$qr=mysql_query($qry);
									$res=mysql_fetch_array($qr);
									
									$amoun=$res['f_percent'];*/
									
							   ?>                      
                               
                               
                                 <td width="49%" height="30"><span class="formtxt">Service Tax Amount</span></td>
                                 <td width="51%">
								<?php 
										$taxid="select * from t_idgen where f_name='t_tax'";		
										$sq=mysql_query($taxid);
										$rw=mysql_fetch_array($sq);		
										
										$idd=$rw['f_id'];
										
										
										$qury="select * from t_tax_details where f_tax_id='$idd'";
										
										$sql=mysql_query($qury);
										$rws=mysql_fetch_array($sql);
										
										$tx=$rws['f_percent'];
								?>
								
								 <input type="hidden" id="tx" name="tx" value="<?php echo $tx; ?>" />
								 
								 <input name="tax" type="text" id="tax" onClick="txfun()" size="15" /></td>
                             </tr>
							 
							
							     <input type="hidden" id="chweit" name="chweit" value="<?php echo $weit; ?>" />
                               
                               <tr>
                                 <td height="30"><span class="formtxt">Total Amount</span></td>
                                 <td><input name="toamount" type="text" id="toamount" size="15" readonly="readonly" onClick="grandtotaltest()" /></td>
                               </tr>
                           </table></td>
                         </tr>
              </table>
<br/>
					   
					   <table width="316" border="0" cellspacing="0" cellpadding="0">
                         <tr>
                           <td height="30" colspan="2" align="center" valign="middle" class="tttxt">Payment Details </td>
                         </tr>
                         <tr>
                           <td height="10" class="formtxt">&nbsp;</td>
                           <td height="10">&nbsp;</td>
                         </tr>
                         <tr>
                           <td height="30" class="formtxt">Mode Of Payment </td>
                           <td height="30"><select name="mode" id="mode" onChange="toggleField(this.value)">
                             <option value="0" selected>-[select]-</option>
                             <option value="Cash">Cash</option>
                             <option value="Credit">Credit</option>
                           </select></td>
                         </tr>
                         <tr>
                           <td height="30" class="formtxt"><div id="ch" style="display:none">Cheque No </div></td>
                           <td height="30"><label>
                             <input type="text" name="cheque" id="cheque"  size="15" style="display:none">
                           </label></td>
                         </tr>
                         <tr>
                           <td width="159" height="30" class="formtxt"><div id="tot" style="display:none">Total Amount</div></td>
                           <td width="157" height="30"><label>
                             <input type="text" name="totam" id="totam" style="display:none" size="15">
                           </label></td>
                         </tr>
                         <tr>
                           <td height="30" class="formtxt"><div id="pay" style="display:none">Payable Amount</div></td>
                           <td height="30"><label>
                             <input type="text" name="payam" id="payam" style="display:none" size="15">
                           </label></td>
                         </tr>
                         <tr>
                           <td height="10" class="formtxt">&nbsp;</td>
                           <td height="10">&nbsp;</td>
                         </tr>
              </table>
                       <p>
  <input type="submit" name="ship_submit" id="ship_submit" value="Submit"  size="45px"/>
</p>
              <p><?php echo $result1;?></p>
            </form>          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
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
